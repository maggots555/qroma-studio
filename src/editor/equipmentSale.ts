import type { LayerData } from "./model";
import { photoSamples } from "./photoCatalog";

// El formulario y el catálogo comparten el identificador y las medidas del banner en píxeles.
export const equipmentSale = {
  id: "venta-equipos", label: "Venta de equipos", width: 323, height: 584,
  photoLayer: "Foto del equipo", samplePhoto: "studio-laptop",
} as const;

// Cada campo indica cómo se muestra en el formulario y qué capa sustituye al armar la receta.
export const equipmentSaleFields = {
  modelo: { label: "Modelo del equipo", layer: "Modelo", maxLength: 80 },
  precio: { label: "Precio", layer: "Precio", maxLength: 24 },
  procesador: { label: "Procesador", layer: "Procesador", maxLength: 80 },
  pantalla: { label: "Pantalla", layer: "Pantalla", maxLength: 80 },
  memoria: { label: "Memoria RAM", layer: "Memoria", maxLength: 32 },
  almacenamiento: { label: "Almacenamiento", layer: "Almacenamiento", maxLength: 32 },
  graficos: { label: "Gráficos", layer: "Gráficos", maxLength: 50 },
  sistema: { label: "Sistema operativo", layer: "Sistema operativo", maxLength: 50 },
  color: { label: "Color", layer: "Color", maxLength: 40 },
  accesorios: { label: "Accesorios incluidos", layer: "Accesorios", maxLength: 50 },
} as const;

export type EquipmentSaleField = keyof typeof equipmentSaleFields;
export type EquipmentSaleDetails = Partial<Record<EquipmentSaleField | "foto", string>>;
export type EquipmentSalePhoto = { id: string; name: string };

// El orden separa los datos principales de las especificaciones en el formulario y en la receta.
export const equipmentSaleKeys = Object.keys(equipmentSaleFields) as EquipmentSaleField[];

type EquipmentSaleChange =
  | { op: "edit"; layer: string; set: Partial<Pick<LayerData, "text" | "assetId" | "x" | "width">> }
  | { op: "remove"; layer: string };

/** Rellena la plantilla instalada con los datos de la ficha y omite las capas de los campos vacíos. */
export function equipmentSaleRecipe(details: EquipmentSaleDetails, uploadedPhotoId?: string) {
  // Cada capa recibe el texto capturado. Una caja sin dato no debe conservar el texto de muestra.
  const changes = equipmentSaleKeys.map((key): EquipmentSaleChange => {
    const layer = equipmentSaleFields[key].layer;
    const value = details[key]?.trim();
    return value ? { op: "edit", layer, set: { text: value } } : { op: "remove", layer };
  });

  // Al omitir una especificación de tarjeta se quitan también su icono y su fondo.
  if (!details.memoria?.trim()) {
    changes.push({ op: "remove", layer: "Tarjeta de memoria" }, { op: "remove", layer: "Icono de memoria" });
  }
  if (!details.almacenamiento?.trim()) {
    changes.push({ op: "remove", layer: "Tarjeta de almacenamiento" }, { op: "remove", layer: "Icono de almacenamiento" });
  }
  // Sin gráficos, el sistema ocupa el renglón completo. La división inferior separa los datos finales.
  if (!details.graficos?.trim() && details.sistema?.trim()) {
    changes.push({ op: "edit", layer: equipmentSaleFields.sistema.layer, set: { x: 22, width: 279 } });
  }
  if (!details.color?.trim() && !details.accesorios?.trim()) {
    changes.push({ op: "remove", layer: "División inferior" });
  }

  // Cada encargo elige una foto. La imagen de muestra solo pertenece a la plantilla del catálogo.
  const photoId = uploadedPhotoId ?? photoSamples.find(({ id }) => id === details.foto)?.id;
  if (!photoId) throw Error("Elige una foto para el anuncio.");
  changes.push({ op: "edit", layer: equipmentSale.photoLayer, set: { assetId: photoId } });
  return {
    name: details.modelo?.trim() || equipmentSale.label,
    base: { type: "template" as const, id: equipmentSale.id },
    changes,
  };
}

/** Convierte la ficha en un encargo con la receta que Gemini mide y compone en Qroma. */
export function equipmentSalePrompt(details: EquipmentSaleDetails, uploadedPhotoId?: string) {
  return [
    `Crea un anuncio de Venta de equipos de ${equipmentSale.width}×${equipmentSale.height} píxeles.`,
    `Consulta qroma_catalogo con id "${equipmentSale.id}". Usa esta plantilla y aplica los cambios de la receta. Conserva sus colores y composición.`,
    ...(uploadedPhotoId ? ["La foto propia viaja en el archivo de origen del trabajo. Usa el assetId de la receta en la capa de foto sin buscar un reemplazo en el catálogo."] : []),
    "Usa los textos exactamente como están. Omite los datos que no se dieron y evita agregar logotipo, zoom, botón o promesas. Mide la receta con vista previa, ajusta las cajas o el tamaño de texto si hace falta y compón el anuncio.",
    JSON.stringify(equipmentSaleRecipe(details, uploadedPhotoId)),
  ].join("\n\n");
}
