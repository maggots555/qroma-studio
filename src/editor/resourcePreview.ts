import { arcSettings } from "./arcGeometry";
import { currentBrandKit } from "./brandKit";
import { backgroundDesigns, graphicStylePaint, techDesigns } from "./designs";
import { diagonalBandStyles, diagonalDesigns } from "./diagonals";
import { graphics, isGraphicStyle } from "./graphics";
import { blank, layer, type LayerData } from "./model";
import { designSubSchemaOf } from "./designSubSchemas";
import { arcNote, ringNote, shapeNotes } from "./shapeNotes";
import { loadImage, renderPNG, surface } from "./Scene";

// La miniatura cabe en el mismo lado que la de una foto, para que el catálogo no mande imágenes enormes.
const thumbnailSide = 160;
// El papel claro deja ver el trazo de muestra. No es un color del anuncio.
const samplePaper = "#f5f8fb";
// El azul de marca basta para ver un ícono o una esquina. El anuncio usa el color que pida la receta.
const sampleInk = "#0132d4";

const sampleNote = "Llena la caja de la capa. width y height son la proporción de la muestra, no un tamaño fijo.";
const plateNote = "La placa solo sirve para ver el logo. No va en el anuncio.";
const defaultsNote = "La miniatura usa los valores iniciales de design.";

export type ResourcePaint = "color" | "ink";

export type ResourceCard = {
  id: string;
  label: string;
  kind: "logo" | "graphic" | "style";
  width: number;
  height: number;
  paint?: ResourcePaint;
  note?: string;
  plate?: string;
  designDefaults?: {
    arcStart?: number;
    arcSweep?: number;
    arcThickness?: number;
    arcArrowheads?: "none" | "start" | "end" | "both";
  };
};

type StyleSample = ResourceCard & {
  ink?: string;
  design?: LayerData["design"];
};

const diagonalNames = new Map<string, string>(diagonalDesigns.map((design) => [design.id, design.name]));
const diagonalStyles = new Map<string, string>(diagonalBandStyles.map((id) => [id, diagonalNames.get(id) ?? id]));
const patterns = new Map<string, (typeof techDesigns)[number]>(techDesigns.map((design) => [design.id, design]));
// Estilos de fondo distintos de `plain` (que ya vive en `graphics` como placa) consultables por `recurso`.
const backgroundStyles = new Map<string, string>(
  backgroundDesigns.filter((design) => design.id !== "plain").map((design) => [design.id, design.label]),
);

/** Encoge una caja para que su lado largo no pase de la miniatura, sin estirar un dibujo chico. */
function thumbnailBox(width: number, height: number) {
  const ratio = Math.min(1, thumbnailSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/** Agranda una caja de muestra hasta el lado de la miniatura, para que un ícono chico se pueda ver. */
function previewBox(width: number, height: number) {
  const ratio = thumbnailSide / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/** Arma la ficha de un recurso del Brand Kit o de una forma vectorial del catálogo. */
export async function resourceCard(id: string): Promise<ResourceCard> {
  const kit = currentBrandKit();
  const brandLogo = kit.logos.find((entry) => entry.id === id);
  if (brandLogo) {
    return {
      id,
      label: brandLogo.label,
      kind: "logo",
      width: brandLogo.width,
      height: brandLogo.height,
      ...(brandLogo.previewBg && { plate: brandLogo.previewBg, note: plateNote }),
    };
  }
  const brandPhoto = kit.photos.find((entry) => entry.id === id);
  if (brandPhoto) {
    return {
      id,
      label: brandPhoto.label,
      kind: "graphic",
      width: brandPhoto.width,
      height: brandPhoto.height,
    };
  }
  if (isGraphicStyle(id)) {
    const graphic = graphics[id];
    const circular = id === "arc" || id === "ring";
    const defaults = circular ? arcSettings() : undefined;
    const note = [shapeNotes[id], id === "arc" ? arcNote : id === "ring" ? ringNote : "", circular ? defaultsNote : ""]
      .filter(Boolean).join(" ");
    const subSchema = designSubSchemaOf(id);
    return {
      id, label: graphic.name, kind: "style", width: graphic.width, height: graphic.height, paint: graphicStylePaint(id),
      ...(note && { note }),
      ...(subSchema && { subSchema }),
      ...(id === "arc" && defaults && { designDefaults: defaults }),
      ...(id === "ring" && defaults && { designDefaults: { arcThickness: defaults.arcThickness } }),
    };
  }
  const pattern = patterns.get(id);
  if (pattern) {
    const width = thumbnailSide;
    const height = Math.max(1, Math.round(width / pattern.ratio));
    return {
      id, label: pattern.label, kind: "style", width, height, paint: graphicStylePaint(id),
      note: [shapeNotes[id], sampleNote, `El color de muestra es ${pattern.ink}.`].filter(Boolean).join(" "),
    };
  }
  const band = diagonalStyles.get(id);
  if (band) {
    return {
      id, label: band, kind: "style", width: thumbnailSide, height: thumbnailSide, paint: graphicStylePaint(id),
      note: sampleNote,
    };
  }
  const backgroundLabel = backgroundStyles.get(id);
  if (backgroundLabel) {
    const subSchema = designSubSchemaOf(id);
    return {
      id,
      label: backgroundLabel,
      kind: "style",
      width: thumbnailSide,
      height: thumbnailSide,
      paint: "color",
      note: [shapeNotes[id], subSchema?.note, sampleNote].filter(Boolean).join(" "),
      ...(subSchema && { subSchema }),
    };
  }
  throw Error(`El recurso «${id}» no está en el catálogo.`);
}

/** Dibuja un archivo de la biblioteca sobre su placa, si la tiene, sin pasarlo por un anuncio. */
async function imageThumbnail(card: ResourceCard) {
  const image = await loadImage(card.id);
  const box = thumbnailBox(card.width, card.height);
  const canvas = surface(box.width, box.height);
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo preparar la miniatura.");
  if (card.plate) {
    context.fillStyle = card.plate;
    context.fillRect(0, 0, box.width, box.height);
  }
  // El archivo puede medir más que el viewBox, pero conserva la misma proporción. Se encaja en la caja reportada.
  const imageRatio = image.naturalWidth / image.naturalHeight;
  const canvasRatio = box.width / box.height;
  const drawnWidth = imageRatio > canvasRatio ? box.width : box.height * imageRatio;
  const drawnHeight = imageRatio > canvasRatio ? box.width / imageRatio : box.height;
  context.drawImage(
    image,
    (box.width - drawnWidth) / 2,
    (box.height - drawnHeight) / 2,
    drawnWidth,
    drawnHeight,
  );
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/** Dibuja una forma o un estilo de fondo con el mismo lienzo del anuncio, en una caja de una sola capa. */
async function styleThumbnail(card: StyleSample) {
  const box = previewBox(card.width, card.height);
  const doc = blank("Muestra", box.width, box.height);
  if (backgroundStyles.has(card.id)) {
    // Los estilos de fondo se renderizan directamente sobre la capa `background` con tonos contrastados de muestra.
    doc.layers = [
      layer("background", card.label, {
        width: box.width,
        height: box.height,
        style: card.id as LayerData["style"],
        color: "#14181f",
        design: {
          middleColor: "#1f2633",
          endColor: "#38bdf8",
          ...(card.design ?? {}),
        },
      }),
    ];
    return blobToBase64(await renderPNG(doc));
  }
  doc.layers = [
    layer("background", "Fondo de muestra", {
      width: box.width, height: box.height, color: samplePaper, locked: true,
    }),
    layer("graphic", card.label, {
      width: box.width,
      height: box.height,
      style: card.id as LayerData["style"],
      color: sampleInk,
      ink: card.ink ?? sampleInk,
      ...(card.design && { design: card.design }),
    }),
  ];
  return blobToBase64(await renderPNG(doc));
}

/** Convierte el PNG del lienzo al mismo texto base64 que ya viaja en la miniatura de una foto. */
function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(Error("No se pudo leer la miniatura."));
        return;
      }
      resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error ?? Error("No se pudo leer la miniatura."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Devuelve la ficha de un recurso que no es foto y, si se pide, su miniatura.
 * La miniatura no se guarda en el anuncio: solo sirve para elegir antes de colocar.
 */
export async function describeResource(id: string, includePreview = false) {
  const card = await resourceCard(id);
  if (!includePreview) return card;
  const pattern = patterns.get(id);
  const preview = card.kind === "style"
    ? await styleThumbnail({
      ...card,
      ink: pattern?.ink,
      design: card.designDefaults,
    })
    : await imageThumbnail(card);
  return { ...card, preview };
}
