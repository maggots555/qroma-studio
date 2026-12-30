import { blank, layer, type TemplateDocument } from "./model";
import { laptopPromotion, repairBanner } from "./commercePresets";
import { equipmentSalePreset } from "./equipmentSalePreset";
import { photoSamples } from "./photoCatalog";
import { publicUrl } from "./publicUrl";
import { serviceResourcePreset } from "./serviceResourcePreset";
import { comicMemePoster, memePoster, quotePoster } from "./posterPresets";
import { beforeAfterMemePreset, expectationRealityMemePreset, faceOffMemePreset } from "./memePresets";
import { concertPoster, eventInvitation, eventStory } from "./editorialPresets";
import {
  keepsakeFilmNightPreset,
  keepsakeOvalRingPreset,
  keepsakePhotoboothStripPreset,
  keepsakePolaroidCoverPreset,
} from "./keepsakePresets";
import { presentationCoverPreset, presentationDataPreset, presentationProcessPreset } from "./presentationPresets";
import { motionKpiPreset, motionLaunchPreset } from "./motionPresets";

/** Relaciona las fotografías instaladas con sus archivos públicos para la vista y la exportación. */
export const bundled: Record<string, string> = Object.fromEntries(
  photoSamples.map(({ id, file }) => [id, publicUrl("/assets/" + file)]),
);

/** Construye la plantilla de muestra Frecuencia Studio con sus fotos, adornos y campos editables. */
export function studio(): TemplateDocument {
  const d = blank("Frecuencia Studio", 1080, 1080);
  /** Prepara una capa de texto con la tipografía y el color base de esta plantilla. */
  const text = (
    name: string,
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fontSize: number,
    more = {},
  ) =>
    layer("text", name, {
      text: value,
      x,
      y,
      width,
      height,
      fontSize,
      ink: "#ffffff",
      bold: true,
      editable: [],
      ...more,
    });
  return {
    ...d,
    id: "frecuencia-studio",
    layers: [
      layer("background", "Fondo degradado", {
        width: 1080,
        height: 1080,
        style: "spectrum",
        color: "#a69be6",
        locked: true,
      }),
      layer("graphic", "Órbitas", {
        x: 10,
        y: 20,
        width: 1070,
        height: 1050,
        style: "rings",
        ink: "#f3eaff",
        locked: true,
      }),
      layer("logo", "Marca SONORA", {
        x: 67,
        y: 65,
        width: 345,
        height: 52,
        style: "wordmark",
        text: "SONORA",
        ink: "#201b38",
      }),
      text("Colección", "AUDIO SERIES   /   01", 605, 73, 407, 45, 24, {
        align: "right",
        ink: "#251e3f",
        font: "Courier New",
      }),
      text("Título", "SONIDO\nPURO.", 62, 181, 980, 465, 182, {
        ink: "#ffffff",
      }),
      layer("photo", "Auriculares", {
        x: 312,
        y: 213,
        width: 735,
        height: 725,
        assetId: "studio-headphones",
        editable: ["asset", "crop"],
      }),
      text("Modelo", "Aura One", 66, 824, 490, 85, 70, { ink: "#201a32" }),
      text("Descripción", "Auriculares inalámbricos", 70, 909, 570, 55, 32, {
        ink: "#2e2940",
        bold: false,
      }),
      layer("badge", "Precio", {
        x: 69,
        y: 976,
        width: 183,
        height: 56,
        color: "#22202b",
        ink: "#ffffff",
        text: "$2,499",
        fontSize: 31,
        bold: true,
        align: "center",
        editable: ["text"],
      }),
      layer("graphic", "Onda de audio", {
        x: 815,
        y: 976,
        width: 195,
        height: 48,
        style: "wave",
        ink: "#282239",
      }),
    ],
  };
}

/**
 * Arma el catálogo inicial con las plantillas de muestra incluidas en Qroma Studio.
 * Marca los textos y fotos que pueden cambiarse al producir una pieza a partir de la plantilla.
 */
export function presets(): TemplateDocument[] {
  return [
    studio(),
    eventInvitation(),
    concertPoster(),
    eventStory(),
    quotePoster(),
    comicMemePoster(),
    faceOffMemePreset(),
    beforeAfterMemePreset(),
    expectationRealityMemePreset(),
    memePoster(),
    laptopPromotion(),
    equipmentSalePreset(),
    repairBanner(),
    serviceResourcePreset(),
    presentationCoverPreset(),
    presentationDataPreset(),
    presentationProcessPreset(),
    keepsakePolaroidCoverPreset(),
    keepsakeOvalRingPreset(),
    keepsakeFilmNightPreset(),
    keepsakePhotoboothStripPreset(),
    motionLaunchPreset(),
    motionKpiPreset(),
  ];
}
