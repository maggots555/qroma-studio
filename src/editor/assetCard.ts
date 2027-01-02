import { applyDarkOutlineCardNote } from "./cutoutDarkOutline";
import { imageDimensionsOf, type ImageOrientation } from "./localImageInfo";
import { normalizedRatio, type NormalizedOpaqueBounds } from "./opaqueBounds";
import { photoSamples } from "./photoCatalog";
import { extractDominantColors } from "./photoPalette";
import { renderPhoto } from "./photoRender";
import { loadImage, surface } from "./Scene";

export type PhotoBackground = "dark" | "light" | "transparent" | "mixed";

export type PhotoCrop = {
  focusX: number;
  focusY: number;
  photoZoom: number;
};

export type PhotoCard = {
  /** Ancho natural de la imagen original en píxeles (no de la miniatura reducida de análisis). */
  width?: number;
  /** Alto natural de la imagen original en píxeles (no de la miniatura reducida de análisis). */
  height?: number;
  /** Relación ancho / alto del archivo original redondeada a centésimas. */
  aspectRatio?: number;
  /** Orientación general (`portrait`, `landscape` o `square`) para elegir cajas proporcionadas. */
  orientation?: ImageOrientation;
  /** Relación ancho / alto real de la silueta opaca sin aire transparente (solo recortes transparentes). */
  opaqueAspectRatio?: number;
  background: PhotoBackground;
  note: string;
  crop: PhotoCrop;
  /** Límites visibles sin píxeles transparentes (0 a 1 de la imagen original), solo en recortes transparentes. */
  opaqueBounds?: NormalizedOpaqueBounds;
  /** true cuando un recorte transparente tiene trazo exterior oscuro (conviene añadir borde sticker claro en fondos oscuros). */
  darkOutline?: true;
  /** Hasta 4 colores hex dominantes representativos de la imagen, separados perceptualmente en OKLab. */
  dominantColors?: string[];
};

// El análisis usa una muestra chica. Los factores de 0 a 1 no cambian al reducir la foto.
const analysisSide = 160;
const borderShare = 0.82;
const transparentAlpha = 20;
const darkLuma = 36;
const lightLuma = 210;

const notes: Record<PhotoBackground, string> = {
  dark: "Fondo oscuro. clear-light no lo quita y puede borrar luces.",
  light: "Fondo claro. clear-light puede quitar el borde que conecta con el exterior.",
  transparent: "El fondo ya es transparente (clear-light no hace falta). Usa fit: contain; con photoZoom: 1 conserva el aire original y la proporción de opaqueBounds, y con crop.photoZoom ajusta la figura a la caja.",
  mixed: "El borde no tiene un solo color. Revisa la foto antes de recortar.",
};

type Sample = { data: Uint8ClampedArray; width: number; height: number };
type Pixel = { r: number; g: number; b: number; a: number; luma: number };

const cards = new Map<string, Promise<PhotoCard>>();

/** Acota un factor de 0 a 1 y deja dos decimales, la misma precisión que usa el encuadre. */
function unit(value: number) {
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

/** Acota el acercamiento al rango de la receta: 1 conserva el encuadre y 8 lo multiplica por ocho. */
function zoom(value: number) {
  return Math.min(8, Math.max(1, Math.round(value * 100) / 100));
}

/** Lee un píxel de la muestra. La luminancia separa un borde negro de uno blanco. */
function pixelAt(sample: Sample, x: number, y: number): Pixel {
  const index = (y * sample.width + x) * 4;
  const r = sample.data[index] ?? 0;
  const g = sample.data[index + 1] ?? 0;
  const b = sample.data[index + 2] ?? 0;
  const a = sample.data[index + 3] ?? 0;
  return { r, g, b, a, luma: 0.2126 * r + 0.7152 * g + 0.0722 * b };
}

/** Reduce la foto a una cuadrícula chica para clasificar el borde sin leer cada píxel original. */
function sampleOf(pixels: ImageData): Sample {
  const step = Math.max(1, Math.ceil(Math.max(pixels.width, pixels.height) / analysisSide));
  const width = Math.ceil(pixels.width / step);
  const height = Math.ceil(pixels.height / step);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = ((y * step) * pixels.width + x * step) * 4;
      const target = (y * width + x) * 4;
      data[target] = pixels.data[source] ?? 0;
      data[target + 1] = pixels.data[source + 1] ?? 0;
      data[target + 2] = pixels.data[source + 2] ?? 0;
      data[target + 3] = pixels.data[source + 3] ?? 0;
    }
  }
  return { data, width, height };
}

/** Recorre el marco exterior. Ese borde es el que clear-light usa para decidir qué quitar. */
function borderPixels(sample: Sample) {
  const pixels: Pixel[] = [];
  for (let y = 0; y < sample.height; y += 1) {
    for (let x = 0; x < sample.width; x += 1) {
      if (x !== 0 && y !== 0 && x !== sample.width - 1 && y !== sample.height - 1) continue;
      pixels.push(pixelAt(sample, x, y));
    }
  }
  return pixels;
}

/** Dice si el borde es transparente, oscuro, claro o mixto. Hace falta casi todo el marco de acuerdo. */
function backgroundOf(border: Pixel[]): PhotoBackground {
  if (!border.length) return "mixed";
  if (border.filter((pixel) => pixel.a < transparentAlpha).length / border.length >= borderShare) return "transparent";
  const opaque = border.filter((pixel) => pixel.a >= transparentAlpha);
  if (!opaque.length) return "transparent";
  if (opaque.filter((pixel) => pixel.luma <= darkLuma).length / opaque.length >= borderShare) return "dark";
  if (opaque.filter((pixel) => pixel.luma >= lightLuma).length / opaque.length >= borderShare) return "light";
  return "mixed";
}

/** Promedia el color del borde para distinguir el motivo del fondo de estudio. */
function referenceColor(border: Pixel[]) {
  const opaque = border.filter((pixel) => pixel.a >= transparentAlpha);
  const source = opaque.length ? opaque : border;
  const total = source.reduce((sum, pixel) => ({
    r: sum.r + pixel.r, g: sum.g + pixel.g, b: sum.b + pixel.b,
  }), { r: 0, g: 0, b: 0 });
  return { r: total.r / source.length, g: total.g / source.length, b: total.b / source.length };
}

/** Señala un píxel que no pertenece al fondo detectado en el borde. */
function isSubject(pixel: Pixel, background: PhotoBackground, reference: { r: number; g: number; b: number }) {
  if (background === "transparent") return pixel.a > transparentAlpha;
  const distance = Math.max(
    Math.abs(pixel.r - reference.r),
    Math.abs(pixel.g - reference.g),
    Math.abs(pixel.b - reference.b),
  );
  if (background === "dark") return pixel.luma > darkLuma + 18 || distance > 28;
  if (background === "light") return pixel.luma < lightLuma - 18 || distance > 28;
  return distance > 36;
}

/**
 * Clasifica el fondo, dimensiones reales y encuadre sugerido a partir de píxeles ya decodificados.
 * Cuando los píxeles fueron reducidos para análisis rápido, recibe `naturalSize` con las dimensiones
 * reales del archivo original para informar `width`, `height`, `aspectRatio`, `orientation` y
 * `opaqueAspectRatio` sin distorsionarse por la miniatura.
 */
export function describePhoto(
  pixels: ImageData,
  naturalSize?: { width: number; height: number },
): PhotoCard {
  const sample = sampleOf(pixels);
  const border = borderPixels(sample);
  const background = backgroundOf(border);
  const reference = referenceColor(border);
  const dominantColors = extractDominantColors(sample, 4);
  const naturalWidth = naturalSize && naturalSize.width > 0 ? naturalSize.width : pixels.width;
  const naturalHeight = naturalSize && naturalSize.height > 0 ? naturalSize.height : pixels.height;
  // Detecta trazo exterior oscuro en recortes transparentes (como garabatos) para sugerir borde sticker en fondos oscuros.
  const { darkOutline, note } = applyDarkOutlineCardNote(background, notes[background], sample);
  let minX = sample.width;
  let minY = sample.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sample.height; y += 1) {
    for (let x = 0; x < sample.width; x += 1) {
      if (!isSubject(pixelAt(sample, x, y), background, reference)) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  // Sin un motivo distinto del borde, el centro y el zoom 1 dejan la foto como está.
  if (maxX < minX || maxY < minY) {
    const dimensions = imageDimensionsOf(naturalWidth, naturalHeight);
    return {
      ...dimensions,
      background,
      note,
      crop: { focusX: 0.5, focusY: 0.5, photoZoom: 1 },
      ...(darkOutline && { darkOutline: true as const }),
      ...(dominantColors.length && { dominantColors }),
    };
  }
  const boxWidth = maxX - minX + 1;
  const boxHeight = maxY - minY + 1;
  // El acercamiento hace que el motivo llene un recorte cuadrado. 1 no recorta de más.
  const photoZoom = zoom(Math.min(sample.width, sample.height) / Math.max(boxWidth, boxHeight));
  // En recortes transparentes informa también la caja visible real (0 a 1) para alinear siluetas sin aire extra.
  const opaqueBounds: NormalizedOpaqueBounds | undefined = background === "transparent"
    ? {
      left: normalizedRatio(minX / sample.width),
      top: normalizedRatio(minY / sample.height),
      right: normalizedRatio((maxX + 1) / sample.width),
      bottom: normalizedRatio((maxY + 1) / sample.height),
    }
    : undefined;
  const dimensions = imageDimensionsOf(naturalWidth, naturalHeight, opaqueBounds);
  return {
    ...dimensions,
    background,
    note,
    crop: {
      focusX: unit((minX + boxWidth / 2) / sample.width),
      focusY: unit((minY + boxHeight / 2) / sample.height),
      photoZoom,
    },
    ...(opaqueBounds && { opaqueBounds }),
    ...(darkOutline && { darkOutline: true as const }),
    ...(dominantColors.length && { dominantColors }),
  };
}

/** Carga una foto, calcula su ficha y la recuerda para no abrirla otra vez en esta página. */
export function photoCard(id: string): Promise<PhotoCard> {
  const cached = cards.get(id);
  if (cached) return cached;
  const pending = loadPhotoCard(id).catch((error: unknown) => {
    cards.delete(id);
    throw error;
  });
  cards.set(id, pending);
  return pending;
}

/** Reduce un bitmap ya decodificado al tamaño de análisis y calcula su ficha preservando sus dimensiones naturales. */
function describeBitmap(source: CanvasImageSource, naturalWidth: number, naturalHeight: number) {
  const scale = Math.min(1, analysisSide / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = surface(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw Error("No se pudo leer la foto.");
  context.drawImage(source, 0, 0, width, height);
  // Pasa naturalWidth/naturalHeight para que la ficha informe el tamaño real del archivo y no el de la muestra de 160 px.
  return describePhoto(context.getImageData(0, 0, width, height), { width: naturalWidth, height: naturalHeight });
}

/** Decodifica la foto a un tamaño de análisis y devuelve la ficha de esos píxeles. */
async function loadPhotoCard(id: string) {
  const image = await loadImage(id);
  return describeBitmap(image, image.naturalWidth, image.naturalHeight);
}

/** Completa las fichas que aún no están en el mapa recibido. Las ya calculadas no se vuelven a abrir. */
export async function photoCardMap(ids: readonly string[], known: Record<string, PhotoCard> = {}) {
  const cardsById = { ...known };
  const missing = ids.filter((id) => !cardsById[id]);
  // De cuatro en cuatro para no decodificar toda la biblioteca al mismo tiempo.
  for (let index = 0; index < missing.length; index += 4) {
    await Promise.all(missing.slice(index, index + 4).map(async (id) => {
      cardsById[id] = await photoCard(id);
    }));
  }
  return cardsById;
}

/** Dibuja una miniatura de hasta 160 px para ver una foto del catálogo sin exportar un anuncio. */
export async function photoThumbnail(id: string) {
  const image = await loadImage(id);
  const ratio = Math.min(1, analysisSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = surface(
    Math.max(1, Math.round(image.naturalWidth * ratio)),
    Math.max(1, Math.round(image.naturalHeight * ratio)),
  );
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo preparar la miniatura.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/** Confirma que la clave pertenece a una foto instalada, no a un logo ni a una plantilla. */
export function libraryPhoto(id: string) {
  return photoSamples.find((photo) => photo.id === id);
}

/** Medidas base de una foto decodificada (dimensiones naturales, colores dominantes y silueta opaca si es transparente). */
export type PhotoOpaqueMetrics = {
  width: number;
  height: number;
  opaqueBounds?: NormalizedOpaqueBounds;
  dominantColors?: string[];
};

/** Clave de caché para distinguir una foto original de su versión retocada con máscara. */
export function photoOpaqueKey(assetId: string, maskId: string | null) {
  return maskId ? `${assetId}|${maskId}` : assetId;
}

/**
 * Reúne las dimensiones naturales, colores dominantes y, en recortes transparentes, los límites opacos normalizados.
 * Si la capa tiene máscara de retoque (`maskId`), analiza la versión ya enmascarada para reflejar
 * recortes con `clear-light` o pincel; si no, reutiliza la caché de `photoCard` y `loadImage`.
 */
export async function photoOpaqueMetrics(targets: readonly { assetId: string; maskId: string | null }[]) {
  const result = new Map<string, PhotoOpaqueMetrics>();
  const unique = new Map<string, { assetId: string; maskId: string | null }>();
  for (const target of targets) {
    unique.set(photoOpaqueKey(target.assetId, target.maskId), target);
  }
  await Promise.all([...unique.entries()].map(async ([key, { assetId, maskId }]) => {
    try {
      if (maskId) {
        const bitmap = await renderPhoto(assetId, maskId, false);
        const width = bitmap instanceof HTMLImageElement ? bitmap.naturalWidth : bitmap.width;
        const height = bitmap instanceof HTMLImageElement ? bitmap.naturalHeight : bitmap.height;
        if (!(width > 0) || !(height > 0)) return;
        const card = describeBitmap(bitmap, width, height);
        result.set(key, {
          width,
          height,
          ...(card.opaqueBounds && { opaqueBounds: card.opaqueBounds }),
          ...(card.dominantColors?.length && { dominantColors: card.dominantColors }),
        });
        return;
      }
      const [card, image] = await Promise.all([photoCard(assetId), loadImage(assetId)]);
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        result.set(key, {
          width: image.naturalWidth,
          height: image.naturalHeight,
          ...(card.opaqueBounds && { opaqueBounds: card.opaqueBounds }),
          ...(card.dominantColors?.length && { dominantColors: card.dominantColors }),
        });
      }
    } catch {
      // Una foto que no se pudo abrir no debe interrumpir la medición del resto de las capas.
    }
  }));
  return result;
}
