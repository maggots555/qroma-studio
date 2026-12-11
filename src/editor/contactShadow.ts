import type { LayerData } from "./model";
import { photoCropBox } from "./photoCrop";

// Un borde casi transparente no es el pie del producto. Evita bajar la sombra por el fleco del recorte.
const alphaFloor = 32;
// La muestra cabe en este lado para encontrar los pies sin leer cada píxel de una foto grande.
const scanLimit = 320;

export type OpaqueBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  ground: number;
  footLeft: number;
  footRight: number;
};

export type ContactShadowLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  opacity: number;
};

type PhotoFrame = Pick<LayerData, "width" | "height" | "fit" | "photoZoom" | "focusX" | "focusY" | "reflection" | "contactShadow" | "design">;
type ImageSize = { width: number; height: number };

const boundsCache = new WeakMap<CanvasImageSource, OpaqueBounds | null>();

/**
 * Encuentra la caja opaca de una foto recortada, en píxeles de esa imagen.
 * Devuelve null si la foto no tiene un producto visible. La caja se reutiliza
 * mientras no cambie la imagen, la máscara o la mejora.
 */
export function opaqueBounds(image: CanvasImageSource & ImageSize): OpaqueBounds | null {
  const cached = boundsCache.get(image);
  if (cached !== undefined) return cached;
  const width = image.width;
  const height = image.height;
  if (width < 1 || height < 1) return null;
  const scale = Math.min(1, scanLimit / Math.max(width, height));
  const scanWidth = Math.max(1, Math.round(width * scale));
  const scanHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = scanWidth;
  canvas.height = scanHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  let pixels: Uint8ClampedArray;
  try {
    context.drawImage(image, 0, 0, scanWidth, scanHeight);
    pixels = context.getImageData(0, 0, scanWidth, scanHeight).data;
  } catch {
    // Una imagen que el navegador no deja leer no debe tumbar el anuncio. Simplemente no proyecta sombra.
    boundsCache.set(image, null);
    return null;
  }
  let left = scanWidth;
  let top = scanHeight;
  let right = -1;
  let bottom = -1;
  const rowCount = new Int32Array(scanHeight);
  const rowLeft = new Int32Array(scanHeight);
  const rowRight = new Int32Array(scanHeight);
  rowLeft.fill(scanWidth);
  rowRight.fill(-1);
  for (let y = 0; y < scanHeight; y += 1) {
    const row = y * scanWidth;
    for (let x = 0; x < scanWidth; x += 1) {
      if (pixels[(row + x) * 4 + 3] <= alphaFloor) continue;
      rowCount[y] += 1;
      if (x < rowLeft[y]) rowLeft[y] = x;
      if (x > rowRight[y]) rowRight[y] = x;
      if (x < left) left = x;
      if (y < top) top = y;
      if (x > right) right = x;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left || bottom < top) {
    boundsCache.set(image, null);
    return null;
  }
  let peak = 0;
  for (const count of rowCount) if (count > peak) peak = count;
  // La base es el último renglón ancho. Un filo de pocos píxeles no debe bajar la sombra lejos del cuerpo.
  const groundCount = peak * 0.22;
  let groundRow = bottom;
  for (let y = bottom; y >= top; y -= 1) {
    if (rowCount[y] >= groundCount) {
      groundRow = y;
      break;
    }
  }
  const band = Math.max(1, Math.round((bottom - top) * 0.06));
  let footLeft = scanWidth;
  let footRight = -1;
  for (let y = Math.max(top, groundRow - band); y <= groundRow; y += 1) {
    if (rowCount[y] < groundCount) continue;
    if (rowLeft[y] < footLeft) footLeft = rowLeft[y];
    if (rowRight[y] > footRight) footRight = rowRight[y];
  }
  if (footRight < footLeft) {
    footLeft = left;
    footRight = right;
  }
  // El borde queda justo después del último píxel opaco, en la escala de la foto original.
  const bounds = {
    left: left * width / scanWidth,
    top: top * height / scanHeight,
    right: (right + 1) * width / scanWidth,
    bottom: (bottom + 1) * height / scanHeight,
    ground: (groundRow + 1) * height / scanHeight,
    footLeft: footLeft * width / scanWidth,
    footRight: (footRight + 1) * width / scanWidth,
  };
  boundsCache.set(image, bounds);
  return bounds;
}

/**
 * Coloca una elipse corta bajo los pies del producto, en píxeles del marco.
 * La fuerza va de 0 a 1, igual que en el inspector y en la receta. 0 no dibuja nada.
 * Si el recorte tapa los pies o la foto llena el marco hasta el borde, no hay piso visible y no inventa una banda.
 */
export function contactShadowLayout(
  frame: PhotoFrame,
  image: ImageSize,
  opaque: OpaqueBounds,
): ContactShadowLayout | null {
  const opacity = frame.contactShadow ?? 0;
  if (!(opacity > 0) || image.width < 1 || image.height < 1) return null;
  const crop = photoCropBox(frame, image);
  const scaleX = crop.width / image.width;
  const scaleY = crop.imageHeight / image.height;
  // Si la foto está volteada verticalmente, su borde superior original pasa a apoyarse en el piso del marco.
  const ground = frame.design?.flipY
    ? crop.height - (crop.y + opaque.top * scaleY)
    : crop.y + opaque.ground * scaleY;
  const footLeft = crop.x + (frame.design?.flipY ? opaque.left : opaque.footLeft) * scaleX;
  const footRight = crop.x + (frame.design?.flipY ? opaque.right : opaque.footRight) * scaleX;
  // Los pies tienen que quedar dentro del área de la foto. El reflejo ocupa otra franja y no es el piso.
  if (ground < 1 || ground > crop.height + 1) return null;
  const left = Math.max(0, footLeft);
  const right = Math.min(frame.width, footRight);
  const visibleWidth = right - left;
  if (visibleWidth < 12) return null;
  // Una foto que llega al borde inferior y a los dos lados no deja transparente donde apoyar la sombra.
  const edge = 3;
  if (ground >= crop.height - edge && left <= edge && right >= frame.width - edge) return null;

  // La elipse es un poco más ancha que la base y baja, para que se lea como piso y no como mancha.
  const rx = Math.max(8, visibleWidth * 0.62);
  const productHeight = Math.max(1, opaque.bottom - opaque.top) * scaleY;
  const ry = Math.min(rx * 0.18, Math.max(8, productHeight * 0.05));
  const cx = (left + right) / 2;
  // El centro queda detrás del producto. Así el borde visible nace en la silueta y no flota debajo.
  let cy = ground - ry * 0.72;
  const lowest = crop.height - ry * 0.45;
  if (cy > lowest) cy = lowest;
  return {
    x: cx - rx,
    y: cy - ry,
    width: rx * 2,
    height: ry * 2,
    cx: rx,
    cy: ry,
    rx,
    ry,
    opacity,
  };
}

/**
 * Pinta la elipse suave que se coloca detrás de la foto.
 * La fuerza 1 no es un negro sólido: el centro llega a poco más de la mitad para que el producto se asiente sin ensuciar el fondo.
 */
export function paintContactShadow(layout: ContactShadowLayout) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(layout.width));
  canvas.height = Math.max(1, Math.ceil(layout.height));
  const context = canvas.getContext("2d");
  if (!context || layout.rx < 1 || layout.ry < 1) return canvas;
  const center = Math.min(0.75, layout.opacity * 0.7);
  context.save();
  context.translate(layout.cx, layout.cy);
  // Estira el círculo hasta la elipse. Así el degradado sigue la forma del piso y no un disco.
  context.scale(1, layout.ry / layout.rx);
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, layout.rx);
  gradient.addColorStop(0, `rgba(0, 0, 0, ${center})`);
  gradient.addColorStop(0.5, `rgba(0, 0, 0, ${center * 0.72})`);
  gradient.addColorStop(0.82, `rgba(0, 0, 0, ${center * 0.28})`);
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(0, 0, layout.rx, 0, Math.PI * 2);
  context.fill();
  context.restore();
  return canvas;
}
