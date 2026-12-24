import { drawFittedContactLabel } from "./contactSheetLabel";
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

// Medidas base de cada tarjeta en píxeles. Permiten leer IDs largos completos en 1 o 2 renglones manteniendo la hoja compacta.
const sheetPadding = 14;
const cellGap = 12;
const cellWidth = 200;
const cellHeight = 198;
const imagePadding = 10;
const labelHeight = 34;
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
    drawFittedContactLabel(context, entry.id, cell.x + cell.width / 2, cell.labelY, cell.width - 12);
  }

  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/** Entrada individual de una lámina para la hoja de contacto previa de una serie o carrusel. */
export type SeriesContactEntry = {
  label: string;
  preview: string;
  /** Total histórico de avisos (respaldo cuando el llamador no separa por severidad). */
  warningCount?: number;
  /** Avisos accionables de legibilidad, contraste, recorte, cobertura o márgenes de seguridad. */
  issueCount?: number;
  /** Avisos informativos (acuerdo de paleta o espacio vacío de contenedor). */
  infoCount?: number;
};

/** Estado visual y sufijo de texto para la tarjeta de una lámina en la hoja de contacto de series. */
export type SeriesContactBadge = {
  tone: "ok" | "info" | "warning";
  suffix: string;
};

// Cotas de cada tarjeta de serie para que los titulares se lean con claridad manteniendo la hoja compacta.
const seriesSheetPadding = 18;
const seriesCellGap = 16;
const seriesImagePadding = 10;
const seriesLabelHeight = 32;
const seriesTargetImageWidth = 320;
// Permite series panorámicas (como banners 1200×450) sin inflar espacio vacío vertical.
const seriesMinImageHeight = 80;
const seriesMaxImageHeight = 440;
// Anchos y topes verticales adaptativos cuando la hoja muestra pocas láminas (p. ej. al revisar `laminas: [7, 9, 12]`).
const seriesSmallBatchWidth = 640;
const seriesSmallBatchMaxHeight = 680;
const seriesMediumBatchWidth = 540;
const seriesMediumBatchMaxHeight = 620;
const warningLabelColor = "#b91c1c";
const infoLabelColor = "#b45309";

/**
 * Elige el ancho objetivo y el alto máximo de cada miniatura según cuántas láminas se muestran.
 * En tandas cortas (1 a 4 láminas) aumenta la nitidez para inspeccionar acentos, bordes y recortes
 * finos; de 5 a 12 láminas conserva el formato compacto original para mantener ligera la hoja.
 */
function seriesTargetDimensions(count: number): { targetWidth: number; maxHeight: number } {
  if (count <= 2) {
    return { targetWidth: seriesSmallBatchWidth, maxHeight: seriesSmallBatchMaxHeight };
  }
  if (count <= 4) {
    return { targetWidth: seriesMediumBatchWidth, maxHeight: seriesMediumBatchMaxHeight };
  }
  return { targetWidth: seriesTargetImageWidth, maxHeight: seriesMaxImageHeight };
}

/**
 * Calcula el tono visual (`warning`, `info` u `ok`) y el sufijo de la etiqueta de cada lámina en la hoja de contacto.
 * Los problemas críticos de legibilidad o composición se destacan en rojo; si solo hay avisos informativos
 * (como paleta o espacio vacío), se marcan en ámbar para distinguirlos al instante.
 */
export function seriesContactBadge(
  entry: Pick<SeriesContactEntry, "warningCount" | "issueCount" | "infoCount">,
): SeriesContactBadge {
  const hasSplit = entry.issueCount !== undefined || entry.infoCount !== undefined;
  const issues = hasSplit ? Math.max(0, entry.issueCount ?? 0) : Math.max(0, entry.warningCount ?? 0);
  const info = hasSplit ? Math.max(0, entry.infoCount ?? 0) : 0;
  if (issues > 0) {
    const issueText = `${issues} ${issues === 1 ? "aviso" : "avisos"}`;
    const suffix = info > 0 ? ` (${issueText} · ${info} info)` : ` (${issueText})`;
    return { tone: "warning", suffix };
  }
  if (info > 0) {
    return { tone: "info", suffix: ` (${info} info)` };
  }
  return { tone: "ok", suffix: "" };
}

/**
 * Calcula la cuadrícula en píxeles para una hoja de contacto de 2 a 12 láminas de una serie,
 * adaptando el alto de cada celda a la proporción real del diseño (`slideWidth × slideHeight`).
 * Es un cálculo puro sin DOM para probarlo en `test:rapido` y compartir cotas exactas al dibujar.
 */
export function seriesContactSheetLayout(
  count: number,
  slideWidth: number,
  slideHeight: number,
): ContactSheetLayout {
  const safeCount = Math.max(1, Math.floor(count));
  // 2-3 láminas van en 1 fila; 4 en 2×2; 5-6 en 3×2; 7-12 en 4 columnas.
  const columns = safeCount <= 3 ? safeCount : safeCount === 4 ? 2 : safeCount <= 6 ? 3 : 4;
  const rows = Math.ceil(safeCount / columns);
  const ratio = Math.max(1, slideHeight) / Math.max(1, slideWidth);
  const { targetWidth, maxHeight } = seriesTargetDimensions(safeCount);
  const rawImageHeight = Math.round(targetWidth * ratio);
  const imageHeight = Math.max(seriesMinImageHeight, Math.min(maxHeight, rawImageHeight));
  // Si el formato es muy alto (como 9:16), ajusta el ancho para conservar la proporción dentro del tope vertical.
  const imageWidth = rawImageHeight > maxHeight
    ? Math.max(160, Math.round(maxHeight / ratio))
    : targetWidth;
  const cardWidth = imageWidth + seriesImagePadding * 2;
  const cardHeight = imageHeight + seriesImagePadding * 2 + seriesLabelHeight;
  const width = seriesSheetPadding * 2 + columns * cardWidth + (columns - 1) * seriesCellGap;
  const height = seriesSheetPadding * 2 + rows * cardHeight + (rows - 1) * seriesCellGap;
  const cells: ContactSheetCell[] = [];

  for (let index = 0; index < safeCount; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = seriesSheetPadding + column * (cardWidth + seriesCellGap);
    const y = seriesSheetPadding + row * (cardHeight + seriesCellGap);
    cells.push({
      x,
      y,
      width: cardWidth,
      height: cardHeight,
      imageBox: {
        x: x + seriesImagePadding,
        y: y + seriesImagePadding,
        width: imageWidth,
        height: imageHeight,
      },
      labelY: y + cardHeight - seriesLabelHeight / 2,
    });
  }
  return { columns, rows, cellWidth: cardWidth, cellHeight: cardHeight, width, height, cells };
}

/**
 * Compone una hoja de contacto PNG (base64 sin prefijo) con todas las láminas de una serie
 * etiquetadas en orden para revisar ritmo visual, jerarquía y avisos antes de exportar.
 */
export async function renderSeriesContactSheet(
  entries: readonly SeriesContactEntry[],
  slideWidth: number,
  slideHeight: number,
): Promise<string> {
  if (!entries.length) throw Error("Se necesita al menos una lámina para la hoja de contacto de la serie.");
  const layout = seriesContactSheetLayout(entries.length, slideWidth, slideHeight);
  const images = await Promise.all(entries.map((entry) => decodePreviewImage(entry.preview)));
  const canvas = surface(layout.width, layout.height);
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo preparar la hoja de contacto de la serie.");

  context.fillStyle = sheetBg;
  context.fillRect(0, 0, layout.width, layout.height);
  context.textAlign = "center";
  context.textBaseline = "middle";

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const cell = layout.cells[index];
    const image = images[index];
    const badge = seriesContactBadge(entry);

    // Tarjeta blanca; marca borde rojo en problemas accionables y ámbar suave cuando solo hay notas informativas.
    context.fillStyle = cardBg;
    context.fillRect(cell.x, cell.y, cell.width, cell.height);
    context.strokeStyle = badge.tone === "warning"
      ? warningLabelColor
      : badge.tone === "info"
        ? infoLabelColor
        : cardBorder;
    context.lineWidth = badge.tone === "warning" ? 2 : badge.tone === "info" ? 1.5 : 1;
    context.strokeRect(cell.x + 0.5, cell.y + 0.5, cell.width - 1, cell.height - 1);

    const scale = Math.min(
      cell.imageBox.width / Math.max(1, image.naturalWidth),
      cell.imageBox.height / Math.max(1, image.naturalHeight),
    );
    const drawnWidth = Math.max(1, image.naturalWidth * scale);
    const drawnHeight = Math.max(1, image.naturalHeight * scale);
    const drawX = cell.imageBox.x + (cell.imageBox.width - drawnWidth) / 2;
    const drawY = cell.imageBox.y + (cell.imageBox.height - drawnHeight) / 2;
    context.drawImage(image, drawX, drawY, drawnWidth, drawnHeight);
    // Un marco sutil alrededor de la lámina evita que diseños con fondo #ffffff se confundan con la tarjeta blanca.
    context.strokeStyle = cardBorder;
    context.lineWidth = 1;
    context.strokeRect(drawX + 0.5, drawY + 0.5, Math.max(1, drawnWidth - 1), Math.max(1, drawnHeight - 1));

    context.fillStyle = badge.tone === "warning"
      ? warningLabelColor
      : badge.tone === "info"
        ? infoLabelColor
        : labelColor;
    // Si hay sufijo de avisos o info, nunca se trunca: solo se recorta el nombre de la lámina si excede el ancho.
    if (badge.suffix) {
      drawFittedLabelWithSuffix(context, entry.label, badge.suffix, cell.x + cell.width / 2, cell.labelY, cell.width - 16);
    } else {
      drawFittedContactLabel(context, entry.label, cell.x + cell.width / 2, cell.labelY, cell.width - 16);
    }
  }

  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/**
 * Dibuja una etiqueta con sufijo fijo (como "(2 avisos)") garantizando que el sufijo siempre
 * permanezca visible aunque el nombre de la lámina tenga que acortarse con puntos suspensivos.
 */
function drawFittedLabelWithSuffix(
  context: CanvasRenderingContext2D,
  label: string,
  suffix: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
) {
  const family = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  const full = `${label}${suffix}`;
  for (const size of [11, 10, 9]) {
    context.font = `600 ${size}px ${family}`;
    if (context.measureText(full).width <= maxWidth) {
      context.fillText(full, centerX, centerY);
      return;
    }
  }
  const ellipsis = "…";
  let cut = label.length;
  while (cut > 1 && context.measureText(`${label.slice(0, cut)}${ellipsis}${suffix}`).width > maxWidth) {
    cut -= 1;
  }
  context.fillText(`${label.slice(0, cut)}${ellipsis}${suffix}`, centerX, centerY);
}

/**
 * Calcula la distribución de una tira panorámica continua en una sola fila horizontal sin separación
 * entre láminas (`gap = 0`), pensada para comprobar cruces de borde en carruseles continuos.
 */
export function seriesStripSheetLayout(
  count: number,
  slideWidth: number,
  slideHeight: number,
) {
  const safeCount = Math.max(1, Math.floor(count));
  const maxTotalWidth = 2200;
  const maxImageHeight = 360;
  const pad = 12;
  const labelBand = 28;
  const rawRatio = Math.max(1, slideHeight) / Math.max(1, slideWidth);
  const targetWidthByTotal = Math.floor((maxTotalWidth - pad * 2) / safeCount);
  const targetWidthByHeight = Math.floor(maxImageHeight / rawRatio);
  const imageWidth = Math.max(96, Math.min(340, targetWidthByTotal, targetWidthByHeight));
  const imageHeight = Math.max(80, Math.round(imageWidth * rawRatio));
  const width = pad * 2 + safeCount * imageWidth;
  const height = pad * 2 + imageHeight + labelBand;
  const cells = Array.from({ length: safeCount }, (_, index) => ({
    x: pad + index * imageWidth,
    y: pad,
    width: imageWidth,
    height: imageHeight,
    labelY: pad + imageHeight + labelBand / 2,
  }));
  return { width, height, imageWidth, imageHeight, pad, labelBand, cells };
}

/**
 * Compone una vista previa PNG (base64 sin prefijo) pegando todas las láminas borde con borde
 * en una sola tira horizontal con una línea guía punteada sutil sobre cada unión.
 */
export async function renderSeriesStripSheet(
  entries: readonly SeriesContactEntry[],
  slideWidth: number,
  slideHeight: number,
): Promise<string> {
  if (!entries.length) throw Error("Se necesita al menos una lámina para la tira panorámica.");
  const layout = seriesStripSheetLayout(entries.length, slideWidth, slideHeight);
  const images = await Promise.all(entries.map((entry) => decodePreviewImage(entry.preview)));
  const canvas = surface(layout.width, layout.height);
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo preparar la tira panorámica de la serie.");

  context.fillStyle = sheetBg;
  context.fillRect(0, 0, layout.width, layout.height);
  context.textAlign = "center";
  context.textBaseline = "middle";

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const cell = layout.cells[index];
    const badge = seriesContactBadge(entry);
    context.drawImage(images[index], cell.x, cell.y, cell.width, cell.height);
    if (index > 0) {
      // Guía punteada tenue en la unión exacta entre láminas para auditar continuidad sin tapar píxeles.
      context.save();
      context.strokeStyle = "rgba(15, 23, 42, 0.35)";
      context.lineWidth = 1;
      context.setLineDash([4, 4]);
      context.beginPath();
      context.moveTo(cell.x + 0.5, cell.y);
      context.lineTo(cell.x + 0.5, cell.y + cell.height);
      context.stroke();
      context.restore();
    }
    context.fillStyle = badge.tone === "warning"
      ? warningLabelColor
      : badge.tone === "info"
        ? infoLabelColor
        : labelColor;
    if (badge.suffix) {
      drawFittedLabelWithSuffix(context, entry.label, badge.suffix, cell.x + cell.width / 2, cell.labelY, cell.width - 8);
    } else {
      drawFittedContactLabel(context, entry.label, cell.x + cell.width / 2, cell.labelY, cell.width - 8);
    }
  }
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}
