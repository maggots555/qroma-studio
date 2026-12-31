import type { Bounds } from "./layerLayout";
import { decorativeFramePalette } from "./photoFrameTint";
import { applyPhotoVignetteToContext, type PhotoVignetteConfig } from "./photoVignette";

/**
 * Marcos fotográficos decorativos aplicados directamente sobre una capa `photo`:
 * - `photoPolaroid`: tarjeta instantánea clásica en papel crema cálido con barbilla inferior amplia.
 * - `photoFilm`: fotograma de película 35 mm en celuloide oscuro con perforaciones reales transparentes.
 *
 * Toda la geometría es 100 % determinista en píxeles de la caja visible para coincidir exactamente
 * entre el lienzo interactivo, la vista previa, `qroma_medir` (`contentZones`) y la exportación PNG.
 */

export const decorativePhotoFrames = ["photoPolaroid", "photoFilm"] as const;
export type DecorativePhotoFrameStyle = (typeof decorativePhotoFrames)[number];

/** Rectángulo con esquinas redondeadas usado para la ventana interior o las perforaciones de película. */
export type RoundedBox = Bounds & { radius: number };

/** Geometría completa de un marco fotográfico decorativo en píxeles locales `[0, width] × [0, height]`. */
export type DecorativePhotoLayout = {
  style: DecorativePhotoFrameStyle;
  /** Radio de las esquinas exteriores de la tarjeta o fotograma. */
  outerRadius: number;
  /** Ventana interior donde se dibuja y recorta la fotografía. */
  window: RoundedBox;
  /** Franja inferior reservada para pie de foto o fecha (solo en `photoPolaroid`). */
  caption?: Bounds;
  /** Orientación de las pistas perforadas en `photoFilm` (`"sides"` = izquierda/derecha, `"edges"` = arriba/abajo). */
  filmOrientation?: "sides" | "edges";
  /** Perforaciones transparentes (*sprocket holes*) del celuloide (solo en `photoFilm`). */
  sprockets?: RoundedBox[];
};

/** Comprueba si el estilo corresponde a uno de los marcos fotográficos decorativos con cuerpo propio. */
export function isDecorativePhotoFrame(style: string): style is DecorativePhotoFrameStyle {
  return style === "photoPolaroid" || style === "photoFilm";
}

/**
 * Calcula las medidas exactas de la ventana interior, la barbilla del Polaroid o las perforaciones
 * del rollo 35 mm para una caja de `width × height` píxeles.
 */
export function decorativePhotoLayout(
  style: DecorativePhotoFrameStyle,
  width: number,
  height: number,
): DecorativePhotoLayout {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const minSide = Math.min(safeW, safeH);

  if (style === "photoPolaroid") {
    // Marco superior y laterales finos (~6.5 % del lado corto) y barbilla inferior amplia (~21 % del alto).
    const sidePad = Math.max(6, Math.min(safeW * 0.12, minSide * 0.068));
    const topPad = sidePad;
    const bottomPad = Math.max(sidePad * 2.7, Math.min(safeH * 0.3, safeH * 0.21));
    const winW = Math.max(4, safeW - sidePad * 2);
    const winH = Math.max(4, safeH - topPad - bottomPad);
    const outerRadius = Math.max(2, Math.min(10, minSide * 0.016));
    const captionTop = topPad + winH + Math.max(4, bottomPad * 0.14);
    const captionH = Math.max(4, safeH - captionTop - Math.max(4, bottomPad * 0.14));
    return {
      style,
      outerRadius,
      window: {
        x: sidePad,
        y: topPad,
        width: winW,
        height: winH,
        radius: Math.max(1, Math.min(4, minSide * 0.006)),
      },
      caption: {
        x: sidePad,
        y: captionTop,
        width: winW,
        height: captionH,
      },
    };
  }

  // `photoFilm`: orienta las pistas de perforaciones arriba/abajo en cajas apaisadas o izquierda/derecha en verticales.
  const horizontal = safeW >= safeH * 1.15;
  const outerRadius = Math.max(2, Math.min(8, minSide * 0.014));
  const sprockets: RoundedBox[] = [];

  if (horizontal) {
    const trackH = Math.max(12, Math.min(safeH * 0.16, minSide * 0.125));
    const sidePad = Math.max(8, Math.min(safeW * 0.06, minSide * 0.045));
    const holeH = Math.max(5, trackH * 0.52);
    const holeW = Math.max(6, holeH * 1.38);
    const holeR = Math.max(1.5, holeH * 0.22);
    const targetStep = holeW * 1.85;
    const count = Math.max(4, Math.min(16, Math.round((safeW - sidePad * 1.2) / targetStep)));
    const span = safeW - sidePad * 1.2;
    const step = span / count;
    const topY = (trackH - holeH) / 2;
    const bottomY = safeH - trackH + (trackH - holeH) / 2;
    for (let i = 0; i < count; i += 1) {
      const cx = sidePad * 0.6 + (i + 0.5) * step;
      const hx = cx - holeW / 2;
      sprockets.push({ x: hx, y: topY, width: holeW, height: holeH, radius: holeR });
      sprockets.push({ x: hx, y: bottomY, width: holeW, height: holeH, radius: holeR });
    }
    return {
      style,
      outerRadius,
      filmOrientation: "edges",
      window: {
        x: sidePad,
        y: trackH,
        width: Math.max(4, safeW - sidePad * 2),
        height: Math.max(4, safeH - trackH * 2),
        radius: Math.max(1.5, Math.min(5, minSide * 0.01)),
      },
      sprockets,
    };
  }

  const trackW = Math.max(12, Math.min(safeW * 0.16, minSide * 0.125));
  const endPad = Math.max(8, Math.min(safeH * 0.06, minSide * 0.045));
  const holeW = Math.max(5, trackW * 0.52);
  const holeH = Math.max(6, holeW * 1.38);
  const holeR = Math.max(1.5, holeW * 0.22);
  const targetStep = holeH * 1.85;
  const count = Math.max(4, Math.min(16, Math.round((safeH - endPad * 1.2) / targetStep)));
  const span = safeH - endPad * 1.2;
  const step = span / count;
  const leftX = (trackW - holeW) / 2;
  const rightX = safeW - trackW + (trackW - holeW) / 2;
  for (let i = 0; i < count; i += 1) {
    const cy = endPad * 0.6 + (i + 0.5) * step;
    const hy = cy - holeH / 2;
    sprockets.push({ x: leftX, y: hy, width: holeW, height: holeH, radius: holeR });
    sprockets.push({ x: rightX, y: hy, width: holeW, height: holeH, radius: holeR });
  }
  return {
    style,
    outerRadius,
    filmOrientation: "sides",
    window: {
      x: trackW,
      y: endPad,
      width: Math.max(4, safeW - trackW * 2),
      height: Math.max(4, safeH - endPad * 2),
      radius: Math.max(1.5, Math.min(5, minSide * 0.01)),
    },
    sprockets,
  };
}

/** Traza un rectángulo redondeado en el contexto 2D actual. */
function traceRoundedRect(ctx: CanvasRenderingContext2D, box: RoundedBox) {
  ctx.beginPath();
  if (box.radius > 0 && typeof ctx.roundRect === "function") {
    ctx.roundRect(box.x, box.y, box.width, box.height, box.radius);
  } else {
    ctx.rect(box.x, box.y, box.width, box.height);
  }
}

/**
 * Pinta una sombra interior sutil alrededor de los cuatro bordes de la ventana fotográfica
 * para que la imagen se perciba empotrada/impresa dentro de la cartulina Polaroid o del celuloide 35 mm.
 */
function drawWindowInnerShadow(ctx: CanvasRenderingContext2D, win: RoundedBox) {
  const depth = Math.max(4, Math.min(14, Math.min(win.width, win.height) * 0.022));
  ctx.save();
  // Borde superior y borde izquierdo ligeramente más marcados para sugerir luz natural desde arriba-izquierda.
  const topGrad = ctx.createLinearGradient(0, win.y, 0, win.y + depth);
  topGrad.addColorStop(0, "rgba(18, 12, 20, 0.2)");
  topGrad.addColorStop(1, "rgba(18, 12, 20, 0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(win.x, win.y, win.width, depth);

  const leftGrad = ctx.createLinearGradient(win.x, 0, win.x + depth, 0);
  leftGrad.addColorStop(0, "rgba(18, 12, 20, 0.16)");
  leftGrad.addColorStop(1, "rgba(18, 12, 20, 0)");
  ctx.fillStyle = leftGrad;
  ctx.fillRect(win.x, win.y, depth, win.height);

  // Contorno inferior y derecho muy suave para cerrar la profundidad de la ventana.
  const bottomGrad = ctx.createLinearGradient(0, win.y + win.height, 0, win.y + win.height - depth * 0.8);
  bottomGrad.addColorStop(0, "rgba(18, 12, 20, 0.1)");
  bottomGrad.addColorStop(1, "rgba(18, 12, 20, 0)");
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(win.x, win.y + win.height - depth * 0.8, win.width, depth * 0.8);

  const rightGrad = ctx.createLinearGradient(win.x + win.width, 0, win.x + win.width - depth * 0.8, 0);
  rightGrad.addColorStop(0, "rgba(18, 12, 20, 0.08)");
  rightGrad.addColorStop(1, "rgba(18, 12, 20, 0)");
  ctx.fillStyle = rightGrad;
  ctx.fillRect(win.x + win.width - depth * 0.8, win.y, depth * 0.8, win.height);
  ctx.restore();
}

/**
 * Dibuja un marco decorativo (`photoPolaroid` o `photoFilm`) sobre el contexto 2D del lienzo auxiliar,
 * invocando `drawPhotoInWindow` ya trasladado y recortado a la ventana interior de la fotografía.
 * Acepta opcionalmente `frameColor` (`design.trackColor`) para teñir el papel o celuloide con degradado táctil,
 * `filmLabel` para la marca de negativo y `windowColor` (`design.photoWindowColor`) para el fondo detrás de recortes transparentes.
 */
export function drawDecorativePhotoFrame(
  ctx: CanvasRenderingContext2D,
  style: DecorativePhotoFrameStyle,
  width: number,
  height: number,
  drawPhotoInWindow: (windowWidth: number, windowHeight: number) => void,
  vignette: PhotoVignetteConfig | null,
  frameColor?: string | null,
  filmLabel?: string | null,
  windowColor?: string | null,
) {
  const layout = decorativePhotoLayout(style, width, height);
  const { window: win, outerRadius } = layout;
  const palette = decorativeFramePalette(style, frameColor, windowColor);

  // 1. Pinta el soporte físico exterior (papel instantáneo o celuloide 35 mm, tintado si llega frameColor).
  ctx.save();
  traceRoundedRect(ctx, { x: 0, y: 0, width, height, radius: outerRadius });
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.start);
  if (style === "photoFilm") grad.addColorStop(0.5, palette.mid);
  grad.addColorStop(1, palette.end);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // 2. Dibuja el interior de la ventana fotográfica (respaldo neutro + foto encuadrada + viñeta + sombra empotrada).
  ctx.save();
  traceRoundedRect(ctx, win);
  ctx.clip();
  ctx.fillStyle = palette.windowBackdrop;
  ctx.fillRect(win.x, win.y, win.width, win.height);
  ctx.save();
  ctx.translate(win.x, win.y);
  drawPhotoInWindow(win.width, win.height);
  if (vignette) {
    applyPhotoVignetteToContext(ctx, win.width, win.height, vignette);
  }
  ctx.restore();
  drawWindowInnerShadow(ctx, win);
  ctx.restore();

  // 3. Traza el bisel sutil interior y los detalles propios de cada soporte.
  if (style === "photoPolaroid") {
    ctx.save();
    traceRoundedRect(ctx, win);
    ctx.strokeStyle = palette.innerEdge;
    ctx.lineWidth = Math.max(1, Math.min(2, Math.min(width, height) * 0.003));
    ctx.stroke();
    // Fino borde de papel exterior para que la tarjeta destaque sobre fondos claros u oscuros.
    traceRoundedRect(ctx, { x: 0.5, y: 0.5, width: Math.max(1, width - 1), height: Math.max(1, height - 1), radius: outerRadius });
    ctx.strokeStyle = palette.outerEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  } else {
    // Sutil línea guía cinematográfica entre la foto y las pistas perforadas con contraste adaptativo.
    ctx.save();
    traceRoundedRect(ctx, win);
    ctx.strokeStyle = palette.innerEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = palette.filmGuide;
    ctx.lineWidth = Math.max(1, Math.min(2, Math.min(width, height) * 0.003));
    if (layout.filmOrientation === "edges") {
      const gap = Math.max(2, win.y * 0.12);
      ctx.beginPath();
      ctx.moveTo(win.x, win.y - gap);
      ctx.lineTo(win.x + win.width, win.y - gap);
      ctx.moveTo(win.x, win.y + win.height + gap);
      ctx.lineTo(win.x + win.width, win.y + win.height + gap);
      ctx.stroke();
    } else {
      const gap = Math.max(2, win.x * 0.12);
      ctx.beginPath();
      ctx.moveTo(win.x - gap, win.y);
      ctx.lineTo(win.x - gap, win.y + win.height);
      ctx.moveTo(win.x + win.width + gap, win.y);
      ctx.lineTo(win.x + win.width + gap, win.y + win.height);
      ctx.stroke();
    }
    ctx.restore();

    // Perfora los orificios de arrastre 35 mm en transparente real (`destination-out`) para que se asome el fondo.
    if (layout.sprockets?.length) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000000";
      for (const hole of layout.sprockets) {
        traceRoundedRect(ctx, hole);
        ctx.fill();
      }
      ctx.restore();
    }

    // Imprime la etiqueta o número de negativo opcional (ej. "05A") en el margen libre entre la ventana y el borde.
    const cleanLabel = filmLabel?.trim();
    if (cleanLabel) {
      ctx.save();
      ctx.fillStyle = palette.filmGuide;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (layout.filmOrientation === "edges") {
        const fontSize = Math.max(8, Math.min(13, win.y * 0.22));
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillText(cleanLabel.toUpperCase(), win.x + win.width / 2, win.y + win.height + (height - (win.y + win.height)) * 0.86);
      } else {
        // En fotogramas verticales aprovecha el borde inferior bajo la ventana, dejando intactas las perforaciones.
        const bottomMargin = height - (win.y + win.height);
        const fontSize = Math.max(8, Math.min(14, bottomMargin * 0.52));
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillText(cleanLabel.toUpperCase(), win.x + win.width / 2, win.y + win.height + bottomMargin * 0.54);
      }
      ctx.restore();
    }
  }
}
