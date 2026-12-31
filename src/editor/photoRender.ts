import { createCanvasBorderGradient } from "./borderGradient";
import { drawDecorativePhotoFrame, type DecorativePhotoFrameStyle } from "./photoDecorativeFrames";
import { applyDuotoneToImageData, type PhotoDuotone } from "./photoDuotone";
import { applyRisographToImageData } from "./photoRisograph";
import { applyPhotoFadeToContext, type PhotoFadeConfig } from "./photoFade";
import { photoCanvasFilter, type PhotoFilter, type PhotoOverlay, type PhotoToneAdjustments } from "./photoStyle";
import { applyPhotoVignetteToContext, type PhotoVignetteConfig } from "./photoVignette";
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
 * Aplica contraste, acabado fotográfico con su intensidad (incluido duotono por luminancia),
 * ajustes básicos de brillo/contraste/saturación, máscara de retoque y velo de color
 * respetando la transparencia real de la imagen (`source-atop`), para no pintar rectángulos sobre recortes PNG.
 */
export async function renderPhoto(
  id: string,
  mask: string | null,
  enhance: boolean,
  filter?: PhotoFilter,
  overlay?: PhotoOverlay | null,
  duotone?: PhotoDuotone | null,
  tone?: Partial<PhotoToneAdjustments> | null,
): Promise<Bitmap> {
  const image = await loadImage(id);
  const cssFilter = photoCanvasFilter(enhance, filter, tone ?? undefined);
  const hasOverlay = Boolean(overlay && overlay.opacity > 0);
  const hasDuotone = Boolean(duotone);
  if (!mask && !cssFilter && !hasOverlay && !hasDuotone) return image;
  // Limita el lienzo auxiliar a 3200 px por lado para mantener consumo estable de memoria.
  const scale = Math.min(
    1,
    3200 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = surface(
    Math.max(1, Math.round(image.naturalWidth * scale)),
    Math.max(1, Math.round(image.naturalHeight * scale)),
  );
  const ctx = canvas.getContext("2d", { willReadFrequently: hasDuotone })!;
  if (cssFilter) ctx.filter = cssFilter;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  ctx.filter = "none";
  if (mask) {
    // La transparencia de la máscara decide qué píxeles de la foto permanecen visibles.
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(await loadImage(mask), 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }
  if (duotone) {
    // Mapea cada píxel opaco a duotono continuo o trama de risografía/semitono sin tocar el canal alfa.
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (duotone.mode === "risograph") {
      applyRisographToImageData(imageData.data, canvas.width, canvas.height, duotone);
    } else {
      applyDuotoneToImageData(imageData.data, duotone);
    }
    ctx.putImageData(imageData, 0, 0);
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
 * Aplica un desenfoque gaussiano con replicación de bordes (*edge clamping*) sobre un lienzo auxiliar,
 * evitando que los píxeles transparentes fuera del marco se mezclen hacia adentro en fotos `cover` o enmarcadas.
 */
function blurSurfaceWithEdgeClamp(source: HTMLCanvasElement, blurPx: number): HTMLCanvasElement {
  const sw = source.width;
  const sh = source.height;
  const pad = Math.max(2, Math.ceil(blurPx * 2.5));
  const padded = surface(sw + pad * 2, sh + pad * 2);
  const pCtx = padded.getContext("2d")!;
  pCtx.drawImage(source, pad, pad);
  // Extiende las cuatro aristas y esquinas 1 px hacia el margen auxiliar para sellar el núcleo gaussiano.
  pCtx.drawImage(source, 0, 0, sw, 1, pad, 0, sw, pad);
  pCtx.drawImage(source, 0, sh - 1, sw, 1, pad, pad + sh, sw, pad);
  pCtx.drawImage(source, 0, 0, 1, sh, 0, pad, pad, sh);
  pCtx.drawImage(source, sw - 1, 0, 1, sh, pad + sw, pad, pad, sh);
  pCtx.drawImage(source, 0, 0, 1, 1, 0, 0, pad, pad);
  pCtx.drawImage(source, sw - 1, 0, 1, 1, pad + sw, 0, pad, pad);
  pCtx.drawImage(source, 0, sh - 1, 1, 1, 0, pad + sh, pad, pad);
  pCtx.drawImage(source, sw - 1, sh - 1, 1, 1, pad + sw, pad + sh, pad, pad);

  const output = surface(sw, sh);
  const oCtx = output.getContext("2d")!;
  oCtx.filter = `blur(${blurPx}px)`;
  oCtx.drawImage(padded, -pad, -pad);
  oCtx.filter = "none";
  return output;
}

/**
 * Recorta una foto a su marco geométrico o caja visible (`frameWidth × frameHeight`) sobre un
 * lienzo auxiliar, aplicando espejo horizontal/vertical, desenfoque con bordes sellados (`blur`),
 * borde sticker de marco y desvanecimiento suave de bordes (`fade`) cuando corresponda.
 *
 * Se usa cuando la foto necesita sombra proyectada fuera del recorte Konva, desvanecimiento alfa
 * en coordenadas del marco visible o desenfoque de profundidad en fotos a sangre/enmarcadas.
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
    /** Borde de tarjeta (`badgeBorderWidth` / `badgeBorderColor` / `badgeBorderEndColor` / `badgeBorderDash`) trazado por dentro del marco. */
    cardBorder?: { width: number; color: string; endColor?: string; angle?: number; dash?: number[] } | null;
    /** Radio de desenfoque gaussiano en píxeles del anuncio (0 lo omite). */
    blur?: number;
    /** Viñeteado radial suave hacia las esquinas dentro del marco visible. */
    vignette?: PhotoVignetteConfig | null;
    /** Configuración de desvanecimiento suave de bordes hacia transparente. */
    fade?: PhotoFadeConfig | null;
    /** Marco decorativo con soporte propio (`photoPolaroid` o `photoFilm`) dibujado alrededor de la ventana interior. */
    decorativeFrame?: DecorativePhotoFrameStyle | null;
    /** Color de papel opcional (`design.trackColor`) pintado detrás de la imagen dentro del marco recortado. */
    framePaperColor?: string | null;
    /** Color opcional de la ventana interior (`design.photoWindowColor`) en `photoPolaroid` y `photoFilm`. */
    frameWindowColor?: string | null;
    /** Etiqueta o número corto opcional impreso en el margen del rollo `photoFilm`. */
    filmLabel?: string | null;
  },
): HTMLCanvasElement {
  const {
    frameWidth, frameHeight, drawX, drawY, drawWidth, drawHeight,
    flipX, flipY, clipFunc, borderSticker, cardBorder = null, blur = 0, vignette = null, fade = null,
    decorativeFrame = null, framePaperColor = null, frameWindowColor = null, filmLabel = null,
  } = options;
  const safeW = Math.max(1, frameWidth);
  const safeH = Math.max(1, frameHeight);
  const scale = Math.min(1, maxStickerSide / Math.max(safeW, safeH));
  const outW = Math.max(1, Math.round(safeW * scale));
  const outH = Math.max(1, Math.round(safeH * scale));
  const canvas = surface(outW, outH);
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

  /** Pinta la foto transformada (con espejo y blur sellado opcional) dentro de una ventana de `targetW × targetH`. */
  const paintPhoto = (targetW: number, targetH: number) => {
    if (blur > 0) {
      const rawW = Math.max(1, Math.round(targetW * scale));
      const rawH = Math.max(1, Math.round(targetH * scale));
      const raw = surface(rawW, rawH);
      const rCtx = raw.getContext("2d")!;
      rCtx.scale(scale, scale);
      if (flipX) {
        rCtx.translate(targetW, 0);
        rCtx.scale(-1, 1);
      }
      if (flipY) {
        rCtx.translate(0, targetH);
        rCtx.scale(1, -1);
      }
      rCtx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
      const blurred = blurSurfaceWithEdgeClamp(raw, blur * scale);
      ctx.drawImage(blurred, 0, 0, targetW, targetH);
    } else {
      ctx.save();
      if (flipX) {
        ctx.translate(targetW, 0);
        ctx.scale(-1, 1);
      }
      if (flipY) {
        ctx.translate(0, targetH);
        ctx.scale(1, -1);
      }
      ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
      ctx.restore();
    }
  };

  if (decorativeFrame) {
    // Los marcos Polaroid y película 35 mm pintan su propio soporte físico (tintable con trackColor) y su ventana interior.
    drawDecorativePhotoFrame(ctx, decorativeFrame, safeW, safeH, paintPhoto, vignette, framePaperColor, filmLabel, frameWindowColor);
  } else {
    // Si el marco recortado lleva fondo de papel, rellena toda la silueta antes de dibujar la imagen transparente.
    if (framePaperColor) {
      ctx.save();
      ctx.fillStyle = framePaperColor;
      ctx.fillRect(0, 0, safeW, safeH);
      ctx.restore();
    }
    paintPhoto(safeW, safeH);
    // Aplica el viñeteado radial sobre la foto antes del borde sticker, fade y borde de tarjeta para que los marcos queden limpios.
    if (vignette) {
      applyPhotoVignetteToContext(ctx, safeW, safeH, vignette);
    }
  }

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

  // Aplica el desvanecimiento suave hacia transparente antes del borde de tarjeta para que el marco quede nítido.
  if (fade) {
    applyPhotoFadeToContext(ctx, safeW, safeH, fade);
  }

  // Traza el borde de tarjeta (sólido o degradado) siguiendo exactamente el contorno del marco.
  if (cardBorder && cardBorder.width > 0) {
    ctx.save();
    ctx.strokeStyle = cardBorder.endColor
      ? createCanvasBorderGradient(ctx, safeW, safeH, cardBorder.color, cardBorder.endColor, cardBorder.angle ?? 45)
      : cardBorder.color;
    ctx.lineJoin = "round";
    if (cardBorder.dash) {
      ctx.setLineDash(cardBorder.dash);
      ctx.lineCap = "round";
    }
    if (clipFunc) {
      // El clip exterior recorta la mitad externa del trazo doble, dejando exactamente `cardBorder.width` hacia adentro.
      ctx.lineWidth = cardBorder.width * 2;
      ctx.beginPath();
      clipFunc(ctx);
      ctx.stroke();
    } else {
      ctx.lineWidth = cardBorder.width;
      const half = cardBorder.width / 2;
      ctx.strokeRect(half, half, Math.max(1, safeW - cardBorder.width), Math.max(1, safeH - cardBorder.width));
    }
    ctx.restore();
  }

  ctx.restore();
  return canvas;
}
