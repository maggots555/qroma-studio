import type Konva from "konva";
import { openAgentArchive } from "./agentArchive";
import { assetIds, type TemplateDocument } from "./model";
import { surface, withRenderedScene } from "./Scene";

type ComparisonScene = Pick<TemplateDocument, "name" | "width" | "height"> & { stage: Konva.Stage };

/** Mantiene las capas listas para dibujar por separado del tamaño del lienzo donde se leen los píxeles. */
async function withArchiveScene<T>(
  url: string,
  role: string,
  inspect: (scene: ComparisonScene, doc: TemplateDocument) => T | Promise<T>,
  reservedIds?: ReadonlySet<string>,
) {
  let ready = false;
  try {
    const { doc } = await openAgentArchive(url, true, reservedIds);
    const { name, width, height } = doc;
    // Solo necesitamos el árbol de capas. Cada franja se dibuja en su propia superficie temporal.
    return await withRenderedScene(doc, (stage) => {
      ready = true;
      return inspect({ name, width, height, stage }, doc);
    }, 1, { width: 1, height: 1 });
  } catch (error) {
    if (ready) throw error;
    throw Error(`No se pudo dibujar el archivo ${role}. ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** Renderiza una franja con las coordenadas del PNG y libera su superficie tras copiar los píxeles. */
function readStrip(stage: Konva.Stage, y: number, width: number, height: number) {
  const strip = stage.toCanvas({ x: 0, y, width, height, pixelRatio: 1 });
  try {
    return new Uint32Array(strip.getContext("2d")!.getImageData(0, 0, width, height).data.buffer);
  } finally {
    strip.width = 0;
  }
}

/** Dibuja la revisión directamente al tamaño de vista previa sin crear un tercer lienzo a escala real. */
function drawPreview(
  stage: Konva.Stage, width: number, height: number, preview: HTMLCanvasElement, mask: HTMLCanvasElement, changed: boolean,
) {
  const context = preview.getContext("2d")!;
  context.fillStyle = "#11182a";
  context.fillRect(0, 0, preview.width, preview.height);
  context.globalAlpha = changed ? 0.5 : 1;
  // Las escalas usan las dimensiones de la comparación para respetar su origen incluso si cambia el tamaño.
  const scale = stage.scale();
  stage.scale({ x: preview.width / width, y: preview.height / height });
  try {
    const thumbnail = stage.toCanvas({ width: preview.width, height: preview.height, pixelRatio: 1 });
    context.drawImage(thumbnail, 0, 0);
  } finally {
    stage.scale(scale);
  }
  context.globalAlpha = 1;
  context.drawImage(mask, 0, 0);
}

/** Compara franjas al tamaño real del PNG y refleja los cambios en una miniatura acotada. */
function comparePixels(original: ComparisonScene, revision: ComparisonScene) {
  // Los lienzos comparten la esquina superior izquierda. El área ganada o perdida también cuenta como cambio.
  const width = Math.max(original.width, revision.width);
  const height = Math.max(original.height, revision.height);
  const scale = Math.min(1, 640 / Math.max(width, height));
  const preview = surface(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  const mask = surface(preview.width, preview.height);
  const overlay = mask.getContext("2d")!;
  const marks = overlay.createImageData(mask.width, mask.height);
  const markedPixels = new Uint32Array(marks.data.buffer);
  const rose = new Uint32Array(Uint8Array.of(255, 65, 119, 255).buffer)[0];
  // La miniatura reserva al menos un píxel para cada diferencia, incluso si la reducción es grande.
  const columns = Int32Array.from({ length: width }, (_, x) => Math.floor(x * mask.width / width));
  let left = width, top = height, right = -1, bottom = -1, changedPixels = 0;

  // El límite mantiene cerca de 4 MB de píxeles por franja, incluso para documentos de 8192 × 8192.
  const rowsPerStrip = Math.max(1, Math.floor(1_000_000 / width));
  for (let start = 0; start < height; start += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip, height - start);
    const first = readStrip(original.stage, start, width, rows);
    const second = readStrip(revision.stage, start, width, rows);
    for (let row = 0; row < rows; row++) {
      const y = start + row;
      const originalWidth = y < original.height ? original.width : 0;
      const revisionWidth = y < revision.height ? revision.width : 0;
      const offset = row * width;
      const markRow = Math.floor(y * mask.height / height) * mask.width;
      for (let x = 0; x < width; x++) {
        if (first[offset + x] === second[offset + x] && (x < originalWidth) === (x < revisionWidth)) continue;
        changedPixels++;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
        // El rosa opaco permite ver cambios finos sobre fotos, texto y zonas transparentes.
        markedPixels[markRow + columns[x]] = rose;
      }
    }
  }
  overlay.putImageData(marks, 0, 0);
  drawPreview(revision.stage, width, height, preview, mask, changedPixels > 0);
  return {
    width, height, changedPixels,
    bounds: changedPixels ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } : null,
    preview: preview.toDataURL("image/png").split(",")[1],
  };
}

/** Compara dos archivos locales sin modificar sus bytes y devuelve el mapa de cambios y sus medidas. */
export async function compareArchives(originalUrl: string, revisionUrl: string) {
  return withArchiveScene(originalUrl, "original", (original, doc) =>
    // La segunda escena conserva sus propios recursos aunque use las mismas claves que la primera.
    withArchiveScene(revisionUrl, "de revisión", (revision) => ({
      original: { name: original.name, width: original.width, height: original.height },
      revision: { name: revision.name, width: revision.width, height: revision.height },
      ...comparePixels(original, revision),
    }), new Set(assetIds(doc))),
  );
}
