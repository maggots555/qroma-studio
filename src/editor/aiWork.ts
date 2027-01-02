import { blank, layer, type TemplateDocument } from "./model";
import { archiveBytes, stageQroma } from "./storage";

/** Marca cada operación del lienzo y la versión de contenido que Deshacer puede recuperar. */
export type CanvasSnapshot = { doc: TemplateDocument; revision: number; contentRevision: number };

/** Liga el contenido del lienzo con el archivo .qroma guardado en el chat local. */
export type RetainedCanvas = { chatId: string; docId: string; contentRevision: number; qroma: string };

/** Los diseños con medida propia pueden adjuntar una foto subida por la persona al lienzo base. */
export type AiAnnouncementTarget = Pick<TemplateDocument, "width" | "height"> & { photoId?: string };

/** Prepara un documento base nuevo con su tamaño y, si aplica, la foto que subió la persona. */
export function announcementSource(name: string, target: AiAnnouncementTarget) {
  const source = blank(name, target.width, target.height);
  // La foto oculta transporta la clave del asset en el documento base para que la receta pueda colocarla.
  if (target.photoId) source.layers.push(layer("photo", "Foto adjunta", { assetId: target.photoId, visible: false }));
  return source;
}

/** Empaqueta el documento y sus recursos como un .qroma en base64 para el historial del chat. */
export async function encodeAiDesign(source: TemplateDocument, signal?: AbortSignal) {
  const bytes = await archiveBytes(source, signal);
  signal?.throwIfAborted();
  // Se convierte por partes para que un ZIP grande no reviente la pila del navegador.
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

/** Describe las capas y grupos del documento abierto (incluyendo animaciones activas) para el contexto del modelo BYOK. */
export function describeCanvas(doc: TemplateDocument) {
  // El documento admite hasta 200 capas; enviamos solo los datos útiles para diseñar sin saturar tokens.
  const layers = doc.layers.map(({ id, name, kind, text, style, visible, x, y, width, height, color, ink, font, fontSize, bold, motion }) => ({
    id, name, kind, text: text.length > 240 ? text.slice(0, 239) + "…" : text, style, visible,
    x, y, width, height, color, ink, font, fontSize, bold,
    ...(motion ? { motion } : {}),
  }));
  const nameById = new Map(doc.layers.map(({ id, name }) => [id, name]));
  const groups = doc.groups?.length
    ? doc.groups.map(({ id, name, layerIds, motion }) => ({
        id,
        name,
        layers: layerIds.map((memberId) => nameById.get(memberId) ?? memberId),
        ...(motion ? { motion } : {}),
      }))
    : undefined;
  return {
    name: doc.name,
    ...(doc.motion ? { motion: doc.motion } : {}),
    layers,
    ...(groups ? { groups } : {}),
  };
}

/** Recupera un archivo .qroma guardado en base64 y prepara sus recursos para abrirlo en el editor. */
export function prepareAiDesign(qroma: string, signal?: AbortSignal) {
  const binary = atob(qroma);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return stageQroma(new File([bytes], "anuncio.qroma", { type: "application/zip" }), signal);
}
