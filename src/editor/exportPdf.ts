import { safePdfLinkUrl, type PdfLinkAnnotation } from "./pdfLinks";

/** Lámina lista para insertarse en una página del PDF como imagen JPEG a sangre completa. */
export type PdfSlideInput = {
  /** Bytes JPEG válidos (comienzan con `0xFF 0xD8`). */
  jpeg: Uint8Array;
  /** Ancho original de la lámina en píxeles. */
  width: number;
  /** Alto original de la lámina en píxeles. */
  height: number;
  /** Nombre opcional usado para el marcador navegable (`/Outlines`) de esta página. */
  name?: string;
  /** Zonas clicables opcionales (en píxeles con origen arriba-izquierda) convertidas a `/Annot /Link`. */
  links?: readonly PdfLinkAnnotation[];
};

// 96 px por pulgada / 72 pt por pulgada = 0.75 pt por píxel.
const pxToPt = 0.75;
// Tope clásico del formato PDF 1.4 para dimensiones de página en puntos (200 pulgadas).
const maxPdfPagePt = 14_400;
const encoder = new TextEncoder();

/** Convierte un número de página PDF a texto decimal compacto y válido (sin notación científica). */
function fmtPdfNumber(value: number): string {
  return Number(value.toFixed(2)).toString();
}

/**
 * Codifica texto para un campo `/Info` de PDF.
 * Si usa solo ASCII imprimible devuelve cadena literal; si incluye acentos u otros símbolos usa UTF-16BE con BOM.
 */
function encodePdfText(value: string): string {
  const safe = value.trim() || "Presentación Qroma";
  const isAscii = /^[\x20-\x7e]*$/.test(safe);
  if (isAscii) {
    return `(${safe.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")})`;
  }
  // BOM UTF-16BE (FEFF) seguido de cada unidad de código en dos bytes hexadecimales.
  let hex = "FEFF";
  for (let i = 0; i < safe.length; i += 1) {
    hex += safe.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
  }
  return `<${hex}>`;
}

/**
 * Convierte dimensiones en píxeles a puntos PDF manteniendo la proporción y respetando el límite del estándar.
 */
export function pdfPageSizePt(widthPx: number, heightPx: number): { widthPt: number; heightPt: number } {
  if (!Number.isFinite(widthPx) || !Number.isFinite(heightPx) || widthPx <= 0 || heightPx <= 0) {
    throw Error("Las dimensiones de la lámina para PDF deben ser positivas.");
  }
  let widthPt = widthPx * pxToPt;
  let heightPt = heightPx * pxToPt;
  const maxSide = Math.max(widthPt, heightPt);
  if (maxSide > maxPdfPagePt) {
    const scale = maxPdfPagePt / maxSide;
    widthPt *= scale;
    heightPt *= scale;
  }
  return { widthPt, heightPt };
}

/** Escapa una URI ASCII ya validada para escribirla como cadena literal dentro de `/A << /S /URI >>`. */
function encodePdfUri(url: string): string {
  return `(${url.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")})`;
}

/**
 * Convierte un rectángulo en píxeles (origen arriba-izquierda) al sistema `/Rect` de PDF
 * (puntos con origen abajo-izquierda), acotado a los bordes de la página.
 */
function toPdfLinkRect(
  link: PdfLinkAnnotation,
  slideWidthPx: number,
  slideHeightPx: number,
  widthPt: number,
  heightPt: number,
): [number, number, number, number] | null {
  const scaleX = widthPt / slideWidthPx;
  const scaleY = heightPt / slideHeightPx;
  const llx = Math.max(0, Math.min(widthPt, link.x * scaleX));
  const urx = Math.max(llx, Math.min(widthPt, (link.x + link.width) * scaleX));
  const lly = Math.max(0, Math.min(heightPt, heightPt - (link.y + link.height) * scaleY));
  const ury = Math.max(lly, Math.min(heightPt, heightPt - link.y * scaleY));
  if (urx - llx < 1 || ury - lly < 1) return null;
  return [llx, lly, urx, ury];
}

/** Concatena bloques binarios en un solo `Uint8Array` sin copias innecesarias por byte. */
function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Genera un archivo PDF 1.4 válido en bytes incrustando cada lámina JPEG como página completa.
 * No requiere dependencias externas ni servidor y funciona igual en navegador y Node.
 */
export function buildSlidesPdf(slides: readonly PdfSlideInput[], title = "Presentación Qroma"): Uint8Array {
  if (!slides.length) {
    throw Error("Selecciona al menos una lámina para exportar a PDF.");
  }
  // Valida todas las imágenes antes de construir la estructura y la tabla xref.
  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i];
    if (slide.jpeg.length < 4 || slide.jpeg[0] !== 0xff || slide.jpeg[1] !== 0xd8) {
      throw Error(`La lámina ${i + 1} no contiene una imagen JPEG válida para PDF.`);
    }
    pdfPageSizePt(slide.width, slide.height);
  }

  // Reserva IDs de objeto PDF: 1 = Catalog, 2 = Pages, 3 = Info, luego 3 objetos por lámina (Page, Image, Content).
  const catalogId = 1;
  const pagesId = 2;
  const infoId = 3;
  const pageIds: number[] = [];
  const bodies: { id: number; data: Uint8Array }[] = [];

  const outlinesId = 4 + slides.length * 3;
  // Las anotaciones de enlace se asignan después de `/Outlines` para no mover ningún ID cuando no hay enlaces.
  let nextAnnotId = outlinesId + 1 + slides.length;
  const annotObjects: { id: number; data: Uint8Array }[] = [];

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i];
    const { widthPt, heightPt } = pdfPageSizePt(slide.width, slide.height);
    const baseId = 4 + i * 3;
    const pageId = baseId;
    const imageId = baseId + 1;
    const contentId = baseId + 2;
    const imageName = `Im${i + 1}`;
    pageIds.push(pageId);

    // Sanea cada enlace y crea sus objetos `/Annot /Subtype /Link` solo cuando la lámina contiene URLs válidas.
    const pageAnnotIds: number[] = [];
    for (const rawLink of slide.links ?? []) {
      const safeUrl = safePdfLinkUrl(rawLink.url);
      if (!safeUrl) continue;
      const rect = toPdfLinkRect(rawLink, slide.width, slide.height, widthPt, heightPt);
      if (!rect) continue;
      const annotId = nextAnnotId;
      nextAnnotId += 1;
      pageAnnotIds.push(annotId);
      const [llx, lly, urx, ury] = rect;
      annotObjects.push({
        id: annotId,
        data: encoder.encode(
          `<< /Type /Annot /Subtype /Link /Rect [${fmtPdfNumber(llx)} ${fmtPdfNumber(lly)} ${fmtPdfNumber(urx)} ${fmtPdfNumber(ury)}] ` +
          `/Border [0 0 0] /A << /S /URI /URI ${encodePdfUri(safeUrl)} >> >>`,
        ),
      });
    }
    const annotsEntry = pageAnnotIds.length
      ? ` /Annots [${pageAnnotIds.map((id) => `${id} 0 R`).join(" ")}]`
      : "";

    const drawStream = `q\n${fmtPdfNumber(widthPt)} 0 0 ${fmtPdfNumber(heightPt)} 0 0 cm\n/${imageName} Do\nQ\n`;
    const drawBytes = encoder.encode(drawStream);

    bodies.push({
      id: pageId,
      data: encoder.encode(
        `<< /Type /Page /Parent ${pagesId} 0 R ` +
        `/MediaBox [0 0 ${fmtPdfNumber(widthPt)} ${fmtPdfNumber(heightPt)}] ` +
        `/Resources << /ProcSet [/PDF /ImageC] /XObject << /${imageName} ${imageId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R${annotsEntry} >>`,
      ),
    });

    const imageHeader = encoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${Math.round(slide.width)} /Height ${Math.round(slide.height)} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${slide.jpeg.length} >>\nstream\n`,
    );
    bodies.push({
      id: imageId,
      data: concatBytes([imageHeader, slide.jpeg, encoder.encode("\nendstream")]),
    });

    const contentHeader = encoder.encode(`<< /Length ${drawBytes.length} >>\nstream\n`);
    bodies.push({
      id: contentId,
      data: concatBytes([contentHeader, drawBytes, encoder.encode("endstream")]),
    });
  }

  // Construye marcadores navegables (`/Outlines`) para que los visores PDF muestren un índice lateral por lámina.
  const outlineItems: { id: number; data: Uint8Array }[] = [];
  for (let i = 0; i < slides.length; i += 1) {
    const itemId = outlinesId + 1 + i;
    const prevPart = i > 0 ? ` /Prev ${itemId - 1} 0 R` : "";
    const nextPart = i < slides.length - 1 ? ` /Next ${itemId + 1} 0 R` : "";
    const label = slides[i].name?.trim() || `Lámina ${i + 1}`;
    outlineItems.push({
      id: itemId,
      data: encoder.encode(
        `<< /Title ${encodePdfText(label)} /Parent ${outlinesId} 0 R ` +
        `/Dest [${pageIds[i]} 0 R /Fit]${prevPart}${nextPart} >>`,
      ),
    });
  }
  const outlinesRoot = {
    id: outlinesId,
    data: encoder.encode(
      `<< /Type /Outlines /First ${outlinesId + 1} 0 R /Last ${outlinesId + slides.length} 0 R /Count ${slides.length} >>`,
    ),
  };

  const objects: { id: number; data: Uint8Array }[] = [
    { id: catalogId, data: encoder.encode(`<< /Type /Catalog /Pages ${pagesId} 0 R /Outlines ${outlinesId} 0 R >>`) },
    {
      id: pagesId,
      data: encoder.encode(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`),
    },
    {
      id: infoId,
      data: encoder.encode(`<< /Title ${encodePdfText(title)} /Producer (Qroma Studio) /Creator (Qroma Studio) >>`),
    },
    ...bodies,
    outlinesRoot,
    ...outlineItems,
    ...annotObjects,
  ];

  // Escribe cabecera binaria (comentario con bytes > 127 recomendado por la especificación PDF 1.4).
  const chunks: Uint8Array[] = [
    new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]),
  ];
  let offset = chunks[0].length;
  const offsets: number[] = new Array(objects.length + 1).fill(0);

  for (const obj of objects) {
    offsets[obj.id] = offset;
    const prefix = encoder.encode(`${obj.id} 0 obj\n`);
    const suffix = encoder.encode("\nendobj\n");
    chunks.push(prefix, obj.data, suffix);
    offset += prefix.length + obj.data.length + suffix.length;
  }

  const xrefStart = offset;
  const xrefLines = [`xref`, `0 ${objects.length + 1}`, `0000000000 65535 f `];
  for (let id = 1; id <= objects.length; id += 1) {
    xrefLines.push(`${String(offsets[id]).padStart(10, "0")} 00000 n `);
  }
  const trailer =
    `${xrefLines.join("\n")}\n` +
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(encoder.encode(trailer));

  return concatBytes(chunks);
}
