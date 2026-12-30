import { strToU8, zipSync } from "fflate";
import type { PptxTransition } from "./deckSourcePlan";
import { notesMasterRelsXml, notesMasterXml, notesSlideRelsXml, notesSlideXml } from "./exportPptxNotes";
import { safePdfLinkUrl, type PdfLinkAnnotation } from "./pdfLinks";
import { normalizeSpeakerNotes } from "./speakerNotes";

export type { PptxTransition } from "./deckSourcePlan";

/** Formato de imagen incrustada dentro de cada diapositiva `.pptx`. */
export type PptxImageFormat = "png" | "jpeg";

/** Diapositiva lista para empaquetarse en el archivo PowerPoint `.pptx`. */
export type PptxSlideInput = {
  /** Bytes de imagen PNG o JPEG. */
  image: Uint8Array;
  /** Formato de la imagen incrustada. */
  format: PptxImageFormat;
  /** Ancho original de la lámina en píxeles. */
  width: number;
  /** Alto original de la lámina en píxeles. */
  height: number;
  /** Nombre legible de la diapositiva (usado en la descripción XML). */
  name?: string;
  /** Notas del orador opcionales incrustadas como `notesSlide` en PowerPoint. */
  notes?: string;
  /** Transición OOXML opcional al entrar a esta diapositiva (`none`, `fade`, `push`, `wipe`). */
  transition?: PptxTransition;
  /** Segundos opcionales para avanzar automáticamente a la siguiente diapositiva (`advTm` en OOXML). */
  autoAdvanceSeconds?: number;
  /** Zonas clicables opcionales (en píxeles con origen arriba-izquierda) convertidas a hipervínculos OOXML. */
  links?: readonly PdfLinkAnnotation[];
};

// 1 pulgada = 914400 EMU; a 96 DPI, 1 px = 9525 EMU exactos.
const pxToEmu = 9525;
// Límites de PowerPoint para `sldSz` (1 pulgada a 56 pulgadas).
const minSlideEmu = 914_400;
const maxSlideEmu = 51_206_400;

// Firma mágica estándar de PNG (8 bytes) y JPEG (SOI: 2 bytes).
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/**
 * Retira caracteres de control prohibidos en XML 1.0 y escapa caracteres reservados
 * para que PowerPoint/Keynote/LibreOffice no marquen el `.pptx` como dañado.
 */
function escapeXml(value: string): string {
  const clean = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
  return clean
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Valida que los bytes de la diapositiva correspondan realmente a una imagen PNG o JPEG. */
function assertValidSlideImage(slide: PptxSlideInput, index: number): void {
  if (!Number.isFinite(slide.width) || !Number.isFinite(slide.height) || slide.width <= 0 || slide.height <= 0) {
    throw Error(`Las dimensiones de la lámina ${index + 1} para PowerPoint deben ser positivas.`);
  }
  if (slide.format === "jpeg") {
    if (slide.image.length < 4 || slide.image[0] !== 0xff || slide.image[1] !== 0xd8) {
      throw Error(`La lámina ${index + 1} no contiene una imagen JPEG válida para PowerPoint.`);
    }
    return;
  }
  const validPng = slide.image.length >= pngSignature.length &&
    pngSignature.every((byte, pos) => slide.image[pos] === byte);
  if (!validPng) {
    throw Error(`La lámina ${index + 1} no contiene una imagen PNG válida para PowerPoint.`);
  }
}

/**
 * Calcula el tamaño de la presentación en EMUs a partir de la primera lámina,
 * conservando su proporción y respetando el rango aceptado por PowerPoint.
 */
export function pptxSlideSizeEmu(widthPx: number, heightPx: number): { cx: number; cy: number } {
  if (!Number.isFinite(widthPx) || !Number.isFinite(heightPx) || widthPx <= 0 || heightPx <= 0) {
    throw Error("Las dimensiones de la lámina para PowerPoint deben ser positivas.");
  }
  let cx = widthPx * pxToEmu;
  let cy = heightPx * pxToEmu;
  const maxSide = Math.max(cx, cy);
  if (maxSide > maxSlideEmu) {
    const scale = maxSlideEmu / maxSide;
    cx *= scale;
    cy *= scale;
  }
  const minSide = Math.min(cx, cy);
  if (minSide < minSlideEmu) {
    const scale = minSlideEmu / minSide;
    cx *= scale;
    cy *= scale;
  }
  return { cx: Math.round(cx), cy: Math.round(cy) };
}

/**
 * Ajusta una lámina dentro de la diapositiva con proporción intacta (*contain* centrado),
 * evitando deformaciones si una serie combina medidas distintas.
 */
function fitSlideRectEmu(
  slideWidthPx: number,
  slideHeightPx: number,
  canvasCx: number,
  canvasCy: number,
): { x: number; y: number; cx: number; cy: number } {
  const scale = Math.min(canvasCx / slideWidthPx, canvasCy / slideHeightPx);
  const cx = Math.round(slideWidthPx * scale);
  const cy = Math.round(slideHeightPx * scale);
  return {
    x: Math.round((canvasCx - cx) / 2),
    y: Math.round((canvasCy - cy) / 2),
    cx,
    cy,
  };
}

/** Construye el XML de `[Content_Types].xml` registrando formatos de imagen, diapositivas y notas opcionales. */
function contentTypesXml(
  slideCount: number,
  hasPng: boolean,
  hasJpeg: boolean,
  noteSlideIndexes: readonly number[],
): string {
  const defaults = [
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`,
    `<Default Extension="xml" ContentType="application/xml"/>`,
    ...(hasPng ? [`<Default Extension="png" ContentType="image/png"/>`] : []),
    ...(hasJpeg ? [`<Default Extension="jpg" ContentType="image/jpeg"/>`] : []),
  ];
  const slideOverrides = Array.from({ length: slideCount }, (_, i) =>
    `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
  );
  const notesOverrides = noteSlideIndexes.length
    ? [
        `<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>`,
        ...noteSlideIndexes.map((index) =>
          `<Override PartName="/ppt/notesSlides/notesSlide${index}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`,
        ),
      ]
    : [];
  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`,
    ...defaults,
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`,
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>`,
    `<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>`,
    `<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>`,
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
    ...slideOverrides,
    ...notesOverrides,
    `</Types>`,
  ].join("");
}

/** Genera el tema base mínimo requerido por PowerPoint, Keynote y LibreOffice. */
function themeXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Qroma">` +
    `<a:themeElements>` +
    `<a:clrScheme name="Qroma">` +
    `<a:dk1><a:srgbClr val="141026"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
    `<a:dk2><a:srgbClr val="292733"/></a:dk2><a:lt2><a:srgbClr val="F4F4F5"/></a:lt2>` +
    `<a:accent1><a:srgbClr val="6D28D9"/></a:accent1><a:accent2><a:srgbClr val="EC4899"/></a:accent2>` +
    `<a:accent3><a:srgbClr val="0EA5E9"/></a:accent3><a:accent4><a:srgbClr val="10B981"/></a:accent4>` +
    `<a:accent5><a:srgbClr val="F59E0B"/></a:accent5><a:accent6><a:srgbClr val="6366F1"/></a:accent6>` +
    `<a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>` +
    `</a:clrScheme>` +
    `<a:fontScheme name="Qroma">` +
    `<a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>` +
    `</a:fontScheme>` +
    `<a:fmtScheme name="Qroma">` +
    `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
    `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
    `</a:fmtScheme>` +
    `</a:themeElements>` +
    `</a:theme>`;
}

/** Genera el nodo `<p:transition>` ECMA-376 para animar el cambio y/o avance automático (`advTm`). */
function slideTransitionXml(transition: PptxTransition = "none", autoAdvanceSeconds?: number): string {
  const hasAuto = typeof autoAdvanceSeconds === "number" && Number.isFinite(autoAdvanceSeconds) && autoAdvanceSeconds > 0;
  const advAttr = hasAuto ? ` advTm="${Math.round(autoAdvanceSeconds * 1000)}"` : "";
  if (transition === "fade") return `<p:transition spd="med"${advAttr}><p:fade/></p:transition>`;
  if (transition === "push") return `<p:transition spd="med"${advAttr}><p:push dir="l"/></p:transition>`;
  if (transition === "wipe") return `<p:transition spd="med"${advAttr}><p:wipe dir="r"/></p:transition>`;
  if (transition === "slideUp") return `<p:transition spd="med"${advAttr}><p:push dir="u"/></p:transition>`;
  if (transition === "slideDown") return `<p:transition spd="med"${advAttr}><p:push dir="d"/></p:transition>`;
  if (transition === "zoom") return `<p:transition spd="med"${advAttr}><p:zoom dir="in"/></p:transition>`;
  if (transition === "zoomOut") return `<p:transition spd="med"${advAttr}><p:zoom dir="out"/></p:transition>`;
  if (transition === "fadeBlack") return `<p:transition spd="med"${advAttr}><p:fade thruBlk="1"/></p:transition>`;
  return hasAuto ? `<p:transition${advAttr}/>` : "";
}

/**
 * Convierte un rectángulo en píxeles de la lámina (origen arriba-izquierda) a EMUs dentro del área
 * `rect` efectivamente ocupada por la imagen incrustada en la diapositiva.
 */
function toPptxLinkRectEmu(
  link: PdfLinkAnnotation,
  slideWidthPx: number,
  slideHeightPx: number,
  rect: { x: number; y: number; cx: number; cy: number },
): { x: number; y: number; cx: number; cy: number } | null {
  const scaleX = rect.cx / slideWidthPx;
  const scaleY = rect.cy / slideHeightPx;
  const x1 = Math.max(0, Math.min(rect.cx, link.x * scaleX));
  const y1 = Math.max(0, Math.min(rect.cy, link.y * scaleY));
  const x2 = Math.max(x1, Math.min(rect.cx, (link.x + link.width) * scaleX));
  const y2 = Math.max(y1, Math.min(rect.cy, (link.y + link.height) * scaleY));
  const cx = Math.round(x2 - x1);
  const cy = Math.round(y2 - y1);
  if (cx < 1 || cy < 1) return null;
  return { x: Math.round(rect.x + x1), y: Math.round(rect.y + y1), cx, cy };
}

/** Genera una forma transparente clicable OOXML (`<p:sp>`) con hipervínculo externo. */
function hyperlinkShapeXml(
  shapeId: number,
  relId: string,
  url: string,
  box: { x: number; y: number; cx: number; cy: number },
  linkNumber: number,
): string {
  const safeUrl = escapeXml(url);
  return `<p:sp>` +
    `<p:nvSpPr><p:cNvPr id="${shapeId}" name="Enlace ${linkNumber}" descr="${safeUrl}">` +
    `<a:hlinkClick r:id="${relId}"/></p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.cx}" cy="${box.cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
    `</p:sp>`;
}

/** Construye una diapositiva OOXML con la imagen ajustada a la caja `rect` y enlaces clicables opcionales. */
function slideXml(
  imageRelId: string,
  title: string,
  rect: { x: number; y: number; cx: number; cy: number },
  transition: PptxTransition = "none",
  linkShapesXml = "",
  autoAdvanceSeconds?: number,
): string {
  const safeTitle = escapeXml(title);
  // Según ECMA-376, <p:transition> va justo después de <p:clrMapOvr>.
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
    `<p:cSld>` +
    `<p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    `<p:pic>` +
    `<p:nvPicPr><p:cNvPr id="2" name="${safeTitle}" descr="${safeTitle}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${imageRelId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr><a:xfrm><a:off x="${rect.x}" y="${rect.y}"/><a:ext cx="${rect.cx}" cy="${rect.cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `</p:pic>` +
    linkShapesXml +
    `</p:spTree>` +
    `</p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>` +
    slideTransitionXml(transition, autoAdvanceSeconds) +
    `</p:sld>`;
}

/**
 * Empaqueta un archivo PowerPoint `.pptx` válido usando `fflate` (ya incluido en Qroma).
 * Cada lámina se coloca como imagen de alta fidelidad en su propia diapositiva.
 */
export function buildSlidesPptx(slides: readonly PptxSlideInput[], title = "Presentación Qroma"): Uint8Array {
  if (!slides.length) {
    throw Error("Selecciona al menos una lámina para exportar a PowerPoint.");
  }
  // Valida dimensiones y firma real de imagen en todas las láminas antes de empaquetar el ZIP OOXML.
  for (let i = 0; i < slides.length; i += 1) assertValidSlideImage(slides[i], i);
  const { cx, cy } = pptxSlideSizeEmu(slides[0].width, slides[0].height);
  const hasPng = slides.some((slide) => slide.format === "png");
  const hasJpeg = slides.some((slide) => slide.format === "jpeg");
  const normalizedNotes = slides.map((slide) => normalizeSpeakerNotes(slide.notes));
  const noteSlideIndexes = normalizedNotes
    .map((text, idx) => (text !== undefined ? idx + 1 : 0))
    .filter((index) => index > 0);
  const hasAnyLinks = slides.some((slide) => (slide.links?.length ?? 0) > 0 && slide.links!.some((l) => safePdfLinkUrl(l.url) !== null));
  const nowIso = new Date().toISOString();
  const safeTitle = escapeXml(title.trim() || "Presentación Qroma");

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypesXml(slides.length, hasPng, hasJpeg, noteSlideIndexes)),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
      `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
      `</Relationships>`,
    ),
    "docProps/core.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
      `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
      `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${safeTitle}</dc:title><dc:creator>Qroma Studio</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>` +
      `</cp:coreProperties>`,
    ),
    "docProps/app.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ` +
      `xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
      `<Application>Qroma Studio</Application><Slides>${slides.length}</Slides>` +
      `<PresentationFormat>Custom</PresentationFormat><ScaleCrop>false</ScaleCrop>` +
      `<LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc>` +
      `<HyperlinksChanged>${hasAnyLinks ? "true" : "false"}</HyperlinksChanged><AppVersion>1.0000</AppVersion>` +
      `</Properties>`,
    ),
    "ppt/presProps.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:presentationPr xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`,
    ),
    "ppt/viewProps.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:viewPr xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`,
    ),
    "ppt/tableStyles.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    ),
    "ppt/theme/theme1.xml": strToU8(themeXml()),
    "ppt/slideMasters/slideMaster1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>` +
      `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>` +
      `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
      `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
      `<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>` +
      `</p:sldMaster>`,
    ),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
      `</Relationships>`,
    ),
    "ppt/slideLayouts/slideLayout1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">` +
      `<p:cSld name="En blanco"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>` +
      `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>` +
      `</p:sldLayout>`,
    ),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>` +
      `</Relationships>`,
    ),
  };

  const presentationRels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>`,
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>`,
    `<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`,
    `<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>`,
  ];
  const slideIds: string[] = [];

  const notesMasterRelId = noteSlideIndexes.length ? `rId${6 + slides.length}` : undefined;
  if (notesMasterRelId) {
    presentationRels.push(
      `<Relationship Id="${notesMasterRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>`,
    );
    files["ppt/notesMasters/notesMaster1.xml"] = strToU8(notesMasterXml());
    files["ppt/notesMasters/_rels/notesMaster1.xml.rels"] = strToU8(notesMasterRelsXml());
  }

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i];
    const index = i + 1;
    const ext = slide.format === "png" ? "png" : "jpg";
    const relId = `rId${5 + index}`;
    const slideTarget = `slides/slide${index}.xml`;
    const mediaName = `image${index}.${ext}`;
    const rect = fitSlideRectEmu(slide.width, slide.height, cx, cy);
    const notesText = normalizedNotes[i];

    presentationRels.push(
      `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="${slideTarget}"/>`,
    );
    slideIds.push(`<p:sldId id="${255 + index}" r:id="${relId}"/>`);

    files[`ppt/media/${mediaName}`] = slide.image;
    const noteRel = notesText !== undefined
      ? `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${index}.xml"/>`
      : "";
    // Agrega hipervínculos externos después de rId3 para no chocar con layout (rId1), imagen (rId2) ni notas (rId3).
    let nextLinkIndex = 1;
    const linkShapes: string[] = [];
    const linkRels: string[] = [];
    for (const rawLink of slide.links ?? []) {
      const safeUrl = safePdfLinkUrl(rawLink.url);
      if (!safeUrl) continue;
      const box = toPptxLinkRectEmu(rawLink, slide.width, slide.height, rect);
      if (!box) continue;
      const linkRelId = `rId${3 + nextLinkIndex}`;
      linkRels.push(
        `<Relationship Id="${linkRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(safeUrl)}" TargetMode="External"/>`,
      );
      linkShapes.push(hyperlinkShapeXml(2 + nextLinkIndex, linkRelId, safeUrl, box, nextLinkIndex));
      nextLinkIndex += 1;
    }
    files[`ppt/slides/slide${index}.xml`] = strToU8(
      slideXml("rId2", slide.name ?? `Lámina ${index}`, rect, slide.transition ?? "none", linkShapes.join(""), slide.autoAdvanceSeconds),
    );
    files[`ppt/slides/_rels/slide${index}.xml.rels`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>` +
      noteRel +
      linkRels.join("") +
      `</Relationships>`,
    );
    if (notesText !== undefined) {
      files[`ppt/notesSlides/notesSlide${index}.xml`] = strToU8(notesSlideXml(notesText));
      files[`ppt/notesSlides/_rels/notesSlide${index}.xml.rels`] = strToU8(notesSlideRelsXml(index));
    }
  }

  files["ppt/_rels/presentation.xml.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    presentationRels.join("") +
    `</Relationships>`,
  );
  const notesMasterIdLst = notesMasterRelId
    ? `<p:notesMasterIdLst><p:notesMasterId r:id="${notesMasterRelId}"/></p:notesMasterIdLst>`
    : "";
  files["ppt/presentation.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
    `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    notesMasterIdLst +
    `<p:sldIdLst>${slideIds.join("")}</p:sldIdLst>` +
    `<p:sldSz cx="${cx}" cy="${cy}" type="custom"/>` +
    `<p:notesSz cx="6858000" cy="9144000"/>` +
    `</p:presentation>`,
  );

  // Las imágenes PNG/JPEG ya están comprimidas, así que level 1 empaqueta rápido sin inflar CPU.
  return zipSync(files, { level: 1 });
}
