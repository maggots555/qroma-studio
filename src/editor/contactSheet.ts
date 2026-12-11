import { surface } from "./photoRender";

/** Entrada individual que se dibuja en una celda de la hoja de contacto del catálogo. */
export type ContactSheetEntry = {
  id: string;
  preview: string;
};

/** Caja de una celda dentro de la hoja de contacto, en píxeles de la imagen generada. */
export type ContactSheetCell = {
  x: number;
  y: number;
  width: number;
  height: number;
  imageBox: { x: number; y: number; width: number; height: number };
  labelY: number;
};

/** Distribución geométrica completa de la hoja de contacto en píxeles. */
export type ContactSheetLayout = {
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  width: number;
  height: number;
  cells: ContactSheetCell[];
};

// Medidas base de cada tarjeta en píxeles. Permiten leer IDs largos completos manteniendo la hoja compacta (<= 864×424 px).
const sheetPadding = 14;
const cellGap = 12;
const cellWidth = 200;
const cellHeight = 192;
const imagePadding = 10;
const labelHeight = 28;
const checkerSize = 10;

// Paleta neutra exclusiva de la hoja de contacto para distinguir recortes claros, oscuros y transparentes.
const sheetBg = "#f1f5f9";
const cardBg = "#ffffff";
const cardBorder = "#cbd5e1";
const checkerLight = "#f8fafc";
const checkerDark = "#e9eef5";
const labelColor = "#0f172a";

/**
 * Calcula la cuadrícula (columnas, filas y cajas en píxeles) para una hoja de contacto de N recursos.
 * Es un cálculo puro sin DOM para poder probarlo en `test:rapido` y compartir las mismas cotas al dibujar.
 */
export function contactSheetLayout(count: number): ContactSheetLayout {
  const safeCount = Math.max(1, Math.floor(count));
  // Hasta 2 van en una fila, 3-4 forman 2×2, 5-6 forman 3×2 y 7-8 forman 4×2.
  const columns = safeCount <= 2 ? safeCount : safeCount <= 4 ? 2 : safeCount <= 6 ? 3 : 4;
  const rows = Math.ceil(safeCount / columns);
  const width = sheetPadding * 2 + columns * cellWidth + (columns - 1) * cellGap;
  const height = sheetPadding * 2 + rows * cellHeight + (rows - 1) * cellGap;
  const imageWidth = cellWidth - imagePadding * 2;
  const imageHeight = cellHeight - imagePadding * 2 - labelHeight;
  const cells: ContactSheetCell[] = [];

  for (let index = 0; index < safeCount; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = sheetPadding + column * (cellWidth + cellGap);
    const y = sheetPadding + row * (cellHeight + cellGap);
    cells.push({
      x,
      y,
      width: cellWidth,
      height: cellHeight,
      imageBox: {
        x: x + imagePadding,
        y: y + imagePadding,
        width: imageWidth,
        height: imageHeight,
      },
      labelY: y + cellHeight - labelHeight / 2,
    });
  }
  return { columns, rows, cellWidth, cellHeight, width, height, cells };
}

/** Decodifica una miniatura PNG en base64 a un elemento de imagen listo para dibujarse en canvas. */
function decodePreviewImage(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error("No se pudo decodificar una miniatura de la hoja de contacto."));
    image.src = `data:image/png;base64,${base64}`;
  });
}

/** Pinta un tablero suave dentro del marco de imagen para hacer evidentes las transparencias y bordes blancos. */
function drawCheckerboard(
  context: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
) {
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  context.fillStyle = checkerLight;
  context.fillRect(box.x, box.y, box.width, box.height);
  context.fillStyle = checkerDark;
  for (let y = box.y; y < box.y + box.height; y += checkerSize) {
    const rowIndex = Math.floor((y - box.y) / checkerSize);
    for (let x = box.x; x < box.x + box.width; x += checkerSize) {
      const colIndex = Math.floor((x - box.x) / checkerSize);
      if ((rowIndex + colIndex) % 2 === 1) {
        context.fillRect(x, y, checkerSize, checkerSize);
      }
    }
  }
  context.restore();
}

/**
 * Ajusta el identificador al ancho disponible reduciendo suavemente la fuente (11 a 9 px)
 * antes de recurrir a puntos suspensivos, para que la mayoría de IDs se lean completos.
 */
function drawFittedLabel(
  context: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
) {
  const family = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  for (const size of [11, 10, 9]) {
    context.font = `600 ${size}px ${family}`;
    if (context.measureText(text).width <= maxWidth) {
      context.fillText(text, centerX, centerY);
      return;
    }
  }
  const ellipsis = "…";
  let cut = text.length;
  while (cut > 1 && context.measureText(text.slice(0, cut) + ellipsis).width > maxWidth) {
    cut -= 1;
  }
  context.fillText(text.slice(0, cut) + ellipsis, centerX, centerY);
}

/**
 * Compone una hoja de contacto PNG (base64 sin prefijo) con las miniaturas etiquetadas por su `id`.
 * Permite inspeccionar de dos a ocho recursos del catálogo en una sola imagen.
 */
export async function renderContactSheet(entries: readonly ContactSheetEntry[]): Promise<string> {
  if (!entries.length) throw Error("Se necesita al menos un recurso para la hoja de contacto.");
  const layout = contactSheetLayout(entries.length);
  const images = await Promise.all(entries.map((entry) => decodePreviewImage(entry.preview)));
  const canvas = surface(layout.width, layout.height);
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo preparar la hoja de contacto.");

  context.fillStyle = sheetBg;
  context.fillRect(0, 0, layout.width, layout.height);

  context.font = "600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const cell = layout.cells[index];
    const image = images[index];

    // Tarjeta blanca con borde sutil para separar cada recurso.
    context.fillStyle = cardBg;
    context.fillRect(cell.x, cell.y, cell.width, cell.height);
    context.strokeStyle = cardBorder;
    context.lineWidth = 1;
    context.strokeRect(cell.x + 0.5, cell.y + 0.5, cell.width - 1, cell.height - 1);

    // Encaja la miniatura conservando su proporción original, sin estirar dibujos pequeños.
    const ratio = Math.min(
      cell.imageBox.width / Math.max(1, image.naturalWidth),
      cell.imageBox.height / Math.max(1, image.naturalHeight),
    );
    const drawnWidth = Math.max(1, image.naturalWidth * ratio);
    const drawnHeight = Math.max(1, image.naturalHeight * ratio);
    const drawX = cell.imageBox.x + (cell.imageBox.width - drawnWidth) / 2;
    const drawY = cell.imageBox.y + (cell.imageBox.height - drawnHeight) / 2;

    // Pinta el tablero exactamente detrás de la miniatura dibujada para no dejar franjas extra junto a muestras opacas.
    drawCheckerboard(context, { x: drawX, y: drawY, width: drawnWidth, height: drawnHeight });
    context.drawImage(image, drawX, drawY, drawnWidth, drawnHeight);

    // Dibuja el id exacto debajo de la miniatura para copiarlo directo en la receta.
    context.fillStyle = labelColor;
    drawFittedLabel(context, entry.id, cell.x + cell.width / 2, cell.labelY, cell.width - 12);
  }

  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}
