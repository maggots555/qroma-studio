import { photoCanvasFilter, type PhotoFilter, type PhotoOverlay } from "./photoStyle";
import { assets, decode } from "./storage";

/** Mapa de bits ya decodificado o procesado en un lienzo auxiliar para dibujar en Konva. */
export type Bitmap = HTMLImageElement | HTMLCanvasElement;

// Tope de resolución en píxeles por lado para generar el contorno sticker sin disparar memoria con photoZoom alto.
const maxStickerSide = 1600;

const bitmaps = new Map<
  string,
  { image: Promise<HTMLImageElement>; pixels: number }
>();

/**
 * Carga y decodifica una imagen por su identificador. Las capas que la necesitan comparten la misma promesa.
 * La caché conserva las imágenes recientes y libera las más antiguas según su cantidad y su costo en píxeles.
 */
export function loadImage(id: string) {
  const cached = bitmaps.get(id);
  if (cached) {
    bitmaps.delete(id);
    bitmaps.set(id, cached);
    return cached.image;
  }
  const entry = { image: assets.get(id).then(decode), pixels: 0 };
  bitmaps.set(id, entry);
  void entry.image.then(
    (image) => {
      entry.pixels = image.naturalWidth * image.naturalHeight;
      let pixels = [...bitmaps.values()].reduce(
        (sum, item) => sum + item.pixels,
        0,
      );
      for (const [key, item] of bitmaps) {
        if (pixels <= 24_000_000 && bitmaps.size <= 48) break;
        if (!item.pixels) continue;
        bitmaps.delete(key);
        pixels -= item.pixels;
      }
    },
    () => bitmaps.delete(id),
  );
  return entry.image;
}

/** Crea un lienzo auxiliar con las dimensiones indicadas en píxeles. */
export function surface(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

/** Convierte el lienzo en un archivo PNG y avisa si el navegador falla al generarlo. */
export function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, fail) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : fail(Error("No se pudo generar el PNG."))),
      "image/png",
    ),
  );
}

/**
 * Prepara la foto que se dibuja en pantalla y en el PNG. Devuelve la imagen original si no requiere retoque.
 * Aplica contraste, acabado fotográfico, máscara de retoque y velo de color respetando la transparencia real
 * de la imagen (mediante `source-atop`), para no pintar un rectángulo sobre PNG recortados.
 */
export async function renderPhoto(
  id: string,
  mask: string | null,
  enhance: boolean,
  filter?: PhotoFilter,
  overlay?: PhotoOverlay | null,
): Promise<Bitmap> {
  const image = await loadImage(id);
  const cssFilter = photoCanvasFilter(enhance, filter);
  const hasOverlay = Boolean(overlay && overlay.opacity > 0);
  if (!mask && !cssFilter && !hasOverlay) return image;
  // Limita el lienzo auxiliar a 3200 px por lado para mantener consumo estable de memoria.
  const scale = Math.min(
    1,
    3200 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = surface(
    Math.max(1, Math.round(image.naturalWidth * scale)),
    Math.max(1, Math.round(image.naturalHeight * scale)),
  );
  const ctx = canvas.getContext("2d")!;
  if (cssFilter) ctx.filter = cssFilter;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  ctx.filter = "none";
  if (mask) {
    // La transparencia de la máscara decide qué píxeles de la foto permanecen visibles.
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(await loadImage(mask), 0, 0, canvas.width, canvas.height);
  }
  if (overlay && overlay.opacity > 0) {
    // source-atop tiñe únicamente los píxeles visibles de la silueta y deja intacto el fondo transparente.
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = overlay.opacity;
    ctx.fillStyle = overlay.fill;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  return canvas;
}

/**
 * Genera una superficie auxiliar con un contorno tipo calcomanía (sticker) alrededor de la silueta
 * real de la imagen. Recibe las medidas de dibujo en píxeles del anuncio y el grosor/color del borde;
 * acota el lienzo auxiliar a `maxStickerSide` px por lado para resistir zoom alto sin consumir demasiada
 * memoria, y devuelve el lienzo junto al margen `pad` en píxeles del anuncio.
 */
export function renderStickerSurface(
  image: Bitmap,
  drawWidth: number,
  drawHeight: number,
  stickerWidth: number,
  stickerColor: string,
): { canvas: HTMLCanvasElement; pad: number } {
  const pad = Math.max(1, Math.ceil(stickerWidth));
  const totalWidth = Math.max(1, drawWidth + pad * 2);
  const totalHeight = Math.max(1, drawHeight + pad * 2);
  const scale = Math.min(1, maxStickerSide / Math.max(totalWidth, totalHeight));
  const safeWidth = Math.max(1, Math.round(drawWidth * scale));
  const safeHeight = Math.max(1, Math.round(drawHeight * scale));
  const scaledRadius = stickerWidth * scale;
  const scaledPad = Math.max(1, Math.round(pad * scale));

  // Primero crea una silueta sólida con el color del sticker respetando la transparencia original.
  const silhouette = surface(safeWidth, safeHeight);
  const silCtx = silhouette.getContext("2d")!;
  silCtx.drawImage(image, 0, 0, safeWidth, safeHeight);
  silCtx.globalCompositeOperation = "source-in";
  silCtx.fillStyle = stickerColor;
  silCtx.fillRect(0, 0, safeWidth, safeHeight);

  const output = surface(safeWidth + scaledPad * 2, safeHeight + scaledPad * 2);
  const ctx = output.getContext("2d")!;

  // Estampa la silueta en anillos radiales para lograr un borde continuo y suave sin huecos internos.
  const rings = scaledRadius > 10 ? [scaledRadius * 0.55, scaledRadius] : [scaledRadius];
  for (const radius of rings) {
    const steps = Math.max(16, Math.min(48, Math.ceil(Math.PI * radius * 1.2)));
    for (let index = 0; index < steps; index++) {
      const angle = (index / steps) * Math.PI * 2;
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius;
      ctx.drawImage(silhouette, scaledPad + dx, scaledPad + dy, safeWidth, safeHeight);
    }
  }

  // Dibuja la foto original encima del contorno para conservar todos los bordes nítidos.
  ctx.drawImage(image, scaledPad, scaledPad, safeWidth, safeHeight);
  return { canvas: output, pad };
}

/**
 * Recorta una foto a su marco geométrico o caja visible (`frameWidth × frameHeight`) sobre un
 * lienzo auxiliar, aplicando espejo horizontal/vertical y borde sticker de marco cuando corresponda.
 *
 * Se usa únicamente cuando una foto enmarcada, en modo `cover`, con `photoZoom > 1` o con reflejo
 * activa la sombra proyectada de silueta (`photoShadowOpacity > 0`): al pintar el resultado fuera
 * del recorte Konva, la sombra sigue el contorno real del recorte y se proyecta libremente hacia afuera.
 */
export function renderFramedPhotoSurface(
  image: Bitmap,
  options: {
    frameWidth: number;
    frameHeight: number;
    drawX: number;
    drawY: number;
    drawWidth: number;
    drawHeight: number;
    flipX: boolean;
    flipY: boolean;
    clipFunc?: (ctx: CanvasRenderingContext2D) => void;
    borderSticker?: { width: number; color: string; isCoverPlain: boolean } | null;
  },
): HTMLCanvasElement {
  const { frameWidth, frameHeight, drawX, drawY, drawWidth, drawHeight, flipX, flipY, clipFunc, borderSticker } = options;
  const safeW = Math.max(1, frameWidth);
  const safeH = Math.max(1, frameHeight);
  const scale = Math.min(1, maxStickerSide / Math.max(safeW, safeH));
  const canvas = surface(Math.max(1, Math.round(safeW * scale)), Math.max(1, Math.round(safeH * scale)));
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.scale(scale, scale);

  // Aplica el recorte del marco geométrico (arco, círculo, bisel, redondeado) o la caja rectangular.
  ctx.beginPath();
  if (clipFunc) {
    clipFunc(ctx);
  } else {
    ctx.rect(0, 0, safeW, safeH);
  }
  ctx.clip();

  // Dibuja la imagen aplicando espejo horizontal y vertical exactamente igual que PhotoArtwork.
  ctx.save();
  if (flipX) {
    ctx.translate(safeW, 0);
    ctx.scale(-1, 1);
  }
  if (flipY) {
    ctx.translate(0, safeH);
    ctx.scale(1, -1);
  }
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  ctx.restore();

  // Traza el borde sticker interior cuando la foto usa marco geométrico o modo cover sin marco.
  if (borderSticker && borderSticker.width > 0) {
    ctx.save();
    ctx.strokeStyle = borderSticker.color;
    ctx.lineJoin = "round";
    if (clipFunc) {
      ctx.lineWidth = borderSticker.width * 2;
      ctx.beginPath();
      clipFunc(ctx);
      ctx.stroke();
    } else if (borderSticker.isCoverPlain) {
      ctx.lineWidth = borderSticker.width;
      const half = borderSticker.width / 2;
      ctx.strokeRect(half, half, Math.max(1, safeW - borderSticker.width), Math.max(1, safeH - borderSticker.width));
    }
    ctx.restore();
  }

  ctx.restore();
  return canvas;
}
