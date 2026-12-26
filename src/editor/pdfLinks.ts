import type { LayerData, TemplateDocument } from "./model";
import { isQrCodeStyle } from "./qrCodeGeometry";

/**
 * Extracción pura y saneamiento de enlaces clicables para incrustar como anotaciones
 * `/Subtype /Link` dentro de las presentaciones PDF exportadas por Qroma Studio.
 *
 * Lo comparten el navegador (`exportDeckBrowser.ts`), el CLI y el MCP (`agentRender.ts`)
 * para que las tres vías produzcan exactamente las mismas zonas clicables.
 */

/** Anotación de enlace clicable en coordenadas de píxeles del diseño (origen arriba a la izquierda). */
export type PdfLinkAnnotation = {
  x: number;
  y: number;
  width: number;
  height: number;
  url: string;
};

// Esquemas seguros permitidos dentro de un PDF exportado (bloquea `javascript:`, `data:`, etc.).
const allowedSchemes = new Set(["https:", "http:", "mailto:", "tel:"]);

// Busca URLs explícitas dentro de capas de texto o distintivos (ej. fuentes en el pie de lámina).
const urlPattern = /(?:https?:\/\/[^\s<>"']+|mailto:[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/giu;

/**
 * Valida y normaliza una URL para anotaciones PDF.
 * Solo admite `https:`, `http:`, `mailto:` y `tel:`; cualquier otro esquema o texto devuelve `null`.
 */
export function safePdfLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/u.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (!allowedSchemes.has(parsed.protocol)) return null;
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Recorta puntuación final ajena a una URL (comas, puntos, corchetes de cierre) pero conserva
 * paréntesis de cierre `)` cuando están balanceados con un `(` dentro de la propia dirección
 * (como en enlaces de Wikipedia: `.../Revolución_Industrial_(prueba)`).
 */
export function trimTrailingUrlPunctuation(raw: string): string {
  let out = raw;
  while (out.length > 0) {
    if (/[.,;:!?\]>]/u.test(out[out.length - 1])) {
      out = out.slice(0, -1);
      continue;
    }
    if (out[out.length - 1] === ")") {
      const openCount = (out.match(/\(/gu) ?? []).length;
      const closeCount = (out.match(/\)/gu) ?? []).length;
      if (closeCount > openCount) {
        out = out.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return out;
}

/**
 * Extrae una única URL explícita desde una capa de texto o distintivo.
 * Si no hay URLs o hay más de una distinta en la misma caja, devuelve `null` para evitar
 * asociar toda la caja al destino equivocado.
 */
export function extractSingleTextUrl(text: string): string | null {
  if (!text) return null;
  const matches = text.match(urlPattern);
  if (!matches?.length) return null;
  const unique = new Set<string>();
  for (const raw of matches) {
    const cleaned = trimTrailingUrlPunctuation(raw);
    const safe = safePdfLinkUrl(cleaned);
    if (safe) unique.add(safe);
  }
  return unique.size === 1 ? [...unique][0] : null;
}

/**
 * Calcula la caja envolvente alineada a los ejes (px) de una capa posiblemente rotada
 * alrededor de su esquina superior izquierda (convención Konva de Qroma).
 */
export function rotatedLayerRect(layer: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">) {
  const angle = ((layer.rotation ?? 0) * Math.PI) / 180;
  if (Math.abs(angle) < 1e-6) {
    return { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
  }
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    { dx: 0, dy: 0 },
    { dx: layer.width, dy: 0 },
    { dx: layer.width, dy: layer.height },
    { dx: 0, dy: layer.height },
  ].map(({ dx, dy }) => ({
    x: layer.x + dx * cos - dy * sin,
    y: layer.y + dx * sin + dy * cos,
  }));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Recorre las capas visibles de una lámina y devuelve sus zonas clicables válidas para PDF:
 * - Códigos QR (`qrCode`) cuyo `text` sea una URL o correo/teléfono válido.
 * - Capas de texto o distintivo (no decorativas) con una sola URL explícita.
 */
export function extractDocumentPdfLinks(doc: TemplateDocument): PdfLinkAnnotation[] {
  const links: PdfLinkAnnotation[] = [];
  for (const layer of doc.layers) {
    if (!layer.visible || layer.width <= 0 || layer.height <= 0) continue;
    let url: string | null = null;
    if (layer.kind === "graphic" && !layer.assetId && isQrCodeStyle(layer.style)) {
      url = safePdfLinkUrl(layer.text);
    } else if ((layer.kind === "text" || layer.kind === "badge") && !layer.assetId && !layer.design?.decorative) {
      url = extractSingleTextUrl(layer.text);
    }
    if (!url) continue;

    const rawBox = rotatedLayerRect(layer);
    const x1 = Math.max(0, Math.min(doc.width, rawBox.x));
    const y1 = Math.max(0, Math.min(doc.height, rawBox.y));
    const x2 = Math.max(0, Math.min(doc.width, rawBox.x + rawBox.width));
    const y2 = Math.max(0, Math.min(doc.height, rawBox.y + rawBox.height));
    if (x2 - x1 < 4 || y2 - y1 < 4) continue;

    links.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, url });
  }
  return links;
}
