import type { Bounds } from "./layerLayout";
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
 * Dibuja un marco decorativo (`photoPolaroid` o `photoFilm`) sobre el contexto 2D del lienzo auxiliar,
 * invocando `drawPhotoInWindow` ya trasladado y recortado a la ventana interior de la fotografía.
 */
export function drawDecorativePhotoFrame(
  ctx: CanvasRenderingContext2D,
  style: DecorativePhotoFrameStyle,
  width: number,
  height: number,
  drawPhotoInWindow: (windowWidth: number, windowHeight: number) => void,
  vignette: PhotoVignetteConfig | null,
) {
  const layout = decorativePhotoLayout(style, width, height);
  const { window: win, outerRadius } = layout;

  // 1. Pinta el soporte físico exterior (papel crema instantáneo o celuloide 35 mm).
  ctx.save();
  traceRoundedRect(ctx, { x: 0, y: 0, width, height, radius: outerRadius });
  if (style === "photoPolaroid") {
    // Papel cálido instantáneo con una sutil caída tonal diagonal para imitar cartulina real.
    const paperGrad = ctx.createLinearGradient(0, 0, width, height);
    paperGrad.addColorStop(0, "#fcfaf5");
    paperGrad.addColorStop(1, "#f2ede2");
    ctx.fillStyle = paperGrad;
    ctx.fill();
  } else {
    // Celuloide negro grafito con ligeros reflejos laterales mate.
    const filmGrad = ctx.createLinearGradient(0, 0, width, height);
    filmGrad.addColorStop(0, "#1c1c21");
    filmGrad.addColorStop(0.5, "#141418");
    filmGrad.addColorStop(1, "#1a1a1f");
    ctx.fillStyle = filmGrad;
    ctx.fill();
  }
  ctx.restore();

  // 2. Dibuja el interior de la ventana fotográfica (respaldo neutro + foto encuadrada + viñeta).
  ctx.save();
  traceRoundedRect(ctx, win);
  ctx.clip();
  ctx.fillStyle = style === "photoPolaroid" ? "#e8e3d8" : "#0b0b0e";
  ctx.fillRect(win.x, win.y, win.width, win.height);
  ctx.save();
  ctx.translate(win.x, win.y);
  drawPhotoInWindow(win.width, win.height);
  if (vignette) {
    applyPhotoVignetteToContext(ctx, win.width, win.height, vignette);
  }
  ctx.restore();
  ctx.restore();

  // 3. Traza el bisel sutil interior y los detalles propios de cada soporte.
  if (style === "photoPolaroid") {
    ctx.save();
    traceRoundedRect(ctx, win);
    ctx.strokeStyle = "rgba(30, 41, 59, 0.14)";
    ctx.lineWidth = Math.max(1, Math.min(2, Math.min(width, height) * 0.003));
    ctx.stroke();
    // Fino borde de papel exterior para que una Polaroid sobre fondo blanco siga destacando con nitidez.
    traceRoundedRect(ctx, { x: 0.5, y: 0.5, width: Math.max(1, width - 1), height: Math.max(1, height - 1), radius: outerRadius });
    ctx.strokeStyle = "rgba(15, 23, 42, 0.09)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  } else {
    // Sutil línea guía cinematográfica en ámbar cálido entre la foto y las pistas perforadas.
    ctx.save();
    traceRoundedRect(ctx, win);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "rgba(244, 185, 88, 0.36)";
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
  }
}
