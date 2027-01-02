import { resolveSlideDurationMs } from "./exportMotion";
import { summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import { formatStoryboardSecond, planMotionStoryboardTimes, type StoryboardSample } from "./motionStoryboardPlan";
import { openAnimatedScene } from "./sceneMotion";
import { surface } from "./Scene";

/**
 * Generador visual de storyboards de animación (`vistaAnimacion: true` en `qroma_medir`).
 *
 * Abre Konva una sola vez por lámina con `openAnimatedScene` a escala de previsualización,
 * captura los 4 instantes clave en milisegundos y arma una tira PNG etiquetada con tiempos
 * y barra de progreso para revisar entradas, revelados, cámara y grupos antes de exportar MP4.
 */

const sheetBg = "#f1f5f9";
const cardBg = "#ffffff";
const borderInk = "#cbd5e1";
const titleInk = "#0f172a";
const mutedInk = "#475569";
const accentInk = "#7c3aed";

/** Captura los cuadros clave de un documento ya montado a la escala indicada. */
async function captureSlideRowFrames(
  doc: TemplateDocument,
  maxCellSide: number,
): Promise<{
  title: string;
  durationMs: number;
  cellWidth: number;
  cellHeight: number;
  frames: Array<{ sample: StoryboardSample; canvas: HTMLCanvasElement }>;
} | null> {
  const summary = summarizeDocumentMotion(doc);
  const effectiveDurationMs = resolveSlideDurationMs(summary, doc.series?.autoAdvanceSeconds);
  // Si `autoAdvanceSeconds` extiende la duración, ese tiempo extra pertenece a la pausa `holdMs`,
  // no a una salida `exit` inexistente.
  const extraHoldMs = Math.max(0, effectiveDurationMs - summary.totalDurationMs);
  const samples = planMotionStoryboardTimes({
    ...summary,
    holdMs: summary.holdMs + extraHoldMs,
    totalDurationMs: effectiveDurationMs,
  });
  if (!samples.length) return null;

  const scale = Math.min(1, maxCellSide / Math.max(doc.width, doc.height));
  const cellWidth = Math.max(60, Math.round(doc.width * scale));
  const cellHeight = Math.max(60, Math.round(doc.height * scale));
  const handle = await openAnimatedScene(doc, {
    scale,
    renderViewport: { width: cellWidth, height: cellHeight },
    initialTimeMs: samples[0].timeMs,
    initialDurationMs: effectiveDurationMs,
  });

  try {
    const frames: Array<{ sample: StoryboardSample; canvas: HTMLCanvasElement }> = [];
    for (const sample of samples) {
      const captured = handle.renderAt(sample.timeMs, effectiveDurationMs);
      // Copia cada cuadro a su propio canvas porque Konva reutiliza el buffer interno en la siguiente llamada.
      const copy = surface(cellWidth, cellHeight);
      copy.getContext("2d")!.drawImage(captured, 0, 0, cellWidth, cellHeight);
      frames.push({ sample, canvas: copy });
    }
    return {
      title: `${doc.name} (${formatStoryboardSecond(effectiveDurationMs)})`,
      durationMs: effectiveDurationMs,
      cellWidth,
      cellHeight,
      frames,
    };
  } finally {
    handle.dispose();
  }
}

/** Dibuja una o varias filas de 4 cuadros clave sobre un lienzo PNG y devuelve base64 sin prefijo. */
function composeStoryboardRows(
  rows: ReadonlyArray<{
    title: string;
    cellWidth: number;
    cellHeight: number;
    frames: ReadonlyArray<{ sample: StoryboardSample; canvas: HTMLCanvasElement }>;
  }>,
): string {
  const pad = 20;
  const gap = 14;
  const rowHeaderH = 26;
  const captionH = 28;
  const cols = rows[0].frames.length;
  const cellW = rows[0].cellWidth;
  const cellH = rows[0].cellHeight;

  const cardW = cellW + 12;
  const cardH = cellH + captionH + 10;
  const rowH = rowHeaderH + cardH + 12;
  const totalW = pad * 2 + cols * cardW + (cols - 1) * gap;
  const totalH = pad * 2 + rows.length * rowH + Math.max(0, rows.length - 1) * 10;

  const canvas = surface(totalW, totalH);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = sheetBg;
  ctx.fillRect(0, 0, totalW, totalH);

  rows.forEach((row, rowIndex) => {
    const y0 = pad + rowIndex * (rowH + 10);
    ctx.fillStyle = titleInk;
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(row.title, pad, y0 + rowHeaderH / 2);

    row.frames.forEach(({ sample, canvas: frameCanvas }, colIndex) => {
      const x = pad + colIndex * (cardW + gap);
      const y = y0 + rowHeaderH;

      // Tarjeta blanca limpia con borde sutil alrededor de cada fotograma.
      ctx.fillStyle = cardBg;
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = borderInk;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cardW - 1, cardH - 1);

      ctx.drawImage(frameCanvas, x + 6, y + 6, cellW, cellH);

      // Mini barra de progreso temporal bajo la miniatura.
      const barX = x + 6;
      const barY = y + 6 + cellH + 4;
      const barW = cellW;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(barX, barY, barW, 3);
      ctx.fillStyle = accentInk;
      ctx.fillRect(barX, barY, Math.max(4, Math.round(barW * sample.fraction)), 3);

      // Etiqueta de tiempo y fase centrada debajo de la barra.
      ctx.fillStyle = mutedInk;
      ctx.font = "500 12px ui-monospace, SFMono-Regular, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sample.label, x + cardW / 2, barY + 15);
    });
  });

  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/**
 * Renderiza el storyboard de 4 cuadros clave de una sola lámina animada (PNG base64 sin prefijo).
 * Devuelve `undefined` si el documento no tiene ninguna capa, grupo ni fondo vivo animado.
 */
export async function renderMotionStoryboard(doc: TemplateDocument): Promise<string | undefined> {
  const row = await captureSlideRowFrames(doc, 360);
  if (!row) return undefined;
  return composeStoryboardRows([row]);
}

/**
 * Renderiza un storyboard compacto para varias láminas animadas de una serie (una fila de 4 cuadros por lámina).
 * Adapta el tamaño de celda para mantener el PNG legible y ágil incluso en carruseles de 7–12 láminas.
 */
export async function renderSeriesMotionStoryboard(
  entries: ReadonlyArray<{ index: number; doc: TemplateDocument }>,
): Promise<string | undefined> {
  // Escala adaptable: 340 px para 1–2 láminas, 240 px para 3–5, 190 px para 6+ láminas.
  const maxCellSide = entries.length <= 2 ? 340 : entries.length <= 5 ? 240 : 190;
  const rows: Array<NonNullable<Awaited<ReturnType<typeof captureSlideRowFrames>>>> = [];
  for (const entry of entries) {
    const row = await captureSlideRowFrames(entry.doc, maxCellSide);
    if (!row) continue;
    rows.push({
      ...row,
      title: `${String(entry.index).padStart(2, "0")} · ${row.title}`,
    });
  }
  if (!rows.length) return undefined;
  return composeStoryboardRows(rows);
}
