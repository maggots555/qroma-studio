import type Konva from "konva";
import type { TemplateDocument } from "./model";

export type LogoCoverageWarning = {
  code: "LOGO_COVERED";
  layer: string;
  index: number;
  cover: string;
  coverIndex: number;
  coveredPercent: number;
};

type PixelBox = { x: number; y: number; width: number; height: number };

// La mitad de opacidad distingue una tapa de una textura tenue. Un trazo aislado puede ocupar solo el 2 % de la marca.
const opaqueAlpha = 128;
const minimumSamples = 4;
const minimumFraction = 0.02;

/** Confirma si dos cajas del lienzo comparten píxeles antes de preparar una muestra. */
function overlaps(a: PixelBox, b: PixelBox) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Recorta la zona del logo a la superficie visible, en píxeles de la etapa de medición. */
function visibleBox(node: Konva.Node) {
  const stage = node.getStage();
  if (!stage) return null;
  const box = node.getClientRect({ skipShadow: true });
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.min(stage.width(), Math.ceil(box.x + box.width)) - x;
  const height = Math.min(stage.height(), Math.ceil(box.y + box.height)) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** Dibuja solo esta capa en la zona del logo y devuelve los canales RGBA de la muestra. */
function pixelsOf(node: Konva.Node, box: PixelBox) {
  // Ambas capas se muestrean en la misma zona y escala para comparar el mismo píxel del anuncio.
  const canvas = node.toCanvas({ ...box, pixelRatio: 1 });
  return canvas.getContext("2d")!.getImageData(0, 0, box.width, box.height).data;
}

/** Devuelve cuánto logo cubre cada capa de encima según la opacidad de sus píxeles dibujados. */
export function logoCoverageWarnings(doc: TemplateDocument, art: Konva.Group): LogoCoverageWarning[] {
  const warnings: LogoCoverageWarning[] = [];
  const nodes = new Map(art.getChildren().map((node) => [node.id(), node]));
  for (const [index, logo] of doc.layers.entries()) {
    if (logo.kind !== "logo" || !logo.visible || logo.opacity < 0.5) continue;
    const node = nodes.get(logo.id);
    const box = node && visibleBox(node);
    if (!node || !box) continue;

    // Solo las capas posteriores pueden cubrir el logo. Sus cajas descartan zonas sin cruce antes de dibujarlas.
    const covers = doc.layers.flatMap((cover, coverIndex) => {
      const coverNode = nodes.get(cover.id);
      return coverIndex > index && cover.visible && cover.opacity >= 0.5 && coverNode &&
        overlaps(box, coverNode.getClientRect({ skipShadow: true })) ? [{ cover, coverNode, coverIndex }] : [];
    });
    if (!covers.length) continue;
    const logoPixels = pixelsOf(node, box);
    const occupied: number[] = [];
    // El canal alfa de la imagen conserva los huecos transparentes del símbolo y del adorno.
    for (let alpha = 3; alpha < logoPixels.length; alpha += 4) {
      if (logoPixels[alpha] >= opaqueAlpha) occupied.push(alpha);
    }
    if (occupied.length < minimumSamples) continue;
    const minimum = Math.max(minimumSamples, Math.ceil(occupied.length * minimumFraction));
    for (const { cover, coverNode, coverIndex } of covers) {
      const coverPixels = pixelsOf(coverNode, box);
      const covered = occupied.reduce((count, alpha) => count + Number(coverPixels[alpha] >= opaqueAlpha), 0);
      if (covered < minimum) continue;
      warnings.push({ code: "LOGO_COVERED", layer: logo.name, index, cover: cover.name, coverIndex,
        coveredPercent: Math.round(100 * covered / occupied.length) });
    }
  }
  return warnings;
}
