import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { localDatabase, transact } from "./database";
import { localDocuments } from "./localDocuments";
import { assetIds, documentSchema, uid, type TemplateDocument } from "./model";
import { bundled } from "./presets";
import { maxArchiveBytes, maxArchiveContents, maxImageBytes } from "./assetLimits";
import { type DocumentArchiveAction, type TemplateCatalog } from "./documentArchive";

/** Contrato común para listar, guardar y administrar el archivo local en IndexedDB. */
export interface TemplateRepository {
  list(): Promise<TemplateCatalog>;
  save(doc: TemplateDocument): Promise<TemplateDocument>;
  manage(doc: TemplateDocument, command: DocumentArchiveAction): Promise<TemplateDocument | null>;
}
/** Lee y almacena los bytes de una imagen o máscara por su identificador. */
export interface AssetRepository {
  get(id: string): Promise<Blob>;
  put(id: string, blob: Blob): Promise<void>;
  remove?(id: string): Promise<void>;
}
const rasterTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const localAssets: AssetRepository = {
  /** Recupera los bytes desde IndexedDB y avisa si la imagen ya no está disponible. */
  async get(id) {
    const blob = await transact<Blob | undefined>(
      ["assets"],
      "readonly",
      (tx, done) => {
        const r = tx.objectStore("assets").get(id);
        r.onsuccess = () => done(r.result);
      },
    );
    if (!blob) throw Error("No se encontró el archivo de imagen.");
    return blob;
  },
  /** Guarda la imagen o máscara bajo la clave que usará la capa. */
  put: (id, blob) =>
    transact<void>(["assets"], "readwrite", (tx, done) => {
      tx.objectStore("assets").put(blob, id);
      done(undefined);
    }),
  /** Borra una imagen o máscara guardada en IndexedDB cuando ya no pertenece a un recurso local. */
  remove: (id) =>
    transact<void>(["assets"], "readwrite", (tx, done) => {
      tx.objectStore("assets").delete(id);
      done(undefined);
    }),
};
/** En el editor standalone la persona siempre puede diseñar plantillas y crear piezas. */
export const access = { design: true, produce: true };
export const documents: TemplateRepository = localDocuments;
export const assets: AssetRepository = {
  /** Busca primero en la colección incluida en Qroma y después en IndexedDB. */
  async get(id) {
    if (Object.hasOwn(bundled, id)) {
      const r = await fetch(bundled[id]);
      if (!r.ok) throw Error("Recurso de colección ausente.");
      return r.blob();
    }
    return localAssets.get(id);
  },
  /** Guarda los recursos nuevos en IndexedDB. */
  put: (id, blob) => localAssets.put(id, blob),
  /** Elimina un recurso del almacén local de IndexedDB. */
  remove: (id) => localAssets.remove!(id),
};
/** Inicia una descarga desde los datos en memoria y después libera la dirección temporal. */
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
/**
 * Empaqueta el documento, las imágenes y sus tipos en un archivo .qroma para abrirlo en otro navegador.
 * Comprueba los tamaños. La señal del chat permite parar entre descargas de recursos.
 */
export async function pack(doc: TemplateDocument, signal?: AbortSignal) {
  const files: Record<string, Uint8Array> = {};
  // Las claves de un paquete abierto por el MCP se pueden reutilizar literalmente.
  const manifest: Record<string, string> = Object.create(null);
  let total = 0;
  for (const id of assetIds(doc)) {
    signal?.throwIfAborted();
    const b = await assets.get(id);
    total += b.size;
    if (total > maxArchiveContents)
      throw Error(
        "Las imágenes superan el tamaño máximo de un archivo .qroma.",
      );
    manifest[id] = b.type;
    files["assets/" + id] = new Uint8Array(await b.arrayBuffer());
  }
  signal?.throwIfAborted();
  files["template.json"] = strToU8(JSON.stringify(doc));
  files["assets.json"] = strToU8(JSON.stringify(manifest));
  if (
    total + files["template.json"].length + files["assets.json"].length >
    maxArchiveContents
  )
    throw Error("El contenido supera el tamaño máximo de un archivo .qroma.");
  const bytes = zipSync(files, { level: 1 });
  if (bytes.length > maxArchiveBytes)
    throw Error("El archivo .qroma supera los 80 MB.");
  return new Blob([new Uint8Array(bytes)], { type: "application/zip" });
}
/** Descarga en el navegador el paquete editable con el nombre del documento. */
export async function share(doc: TemplateDocument) {
  download(doc.name + ".qroma", await pack(doc));
}

/** Empaqueta el diseño para el chat. signal detiene la preparación entre recursos. */
export async function archiveBytes(doc: TemplateDocument, signal?: AbortSignal) {
  const blob = await pack(doc, signal);
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Deja las imágenes de un .qroma listas para el lienzo sin guardar el documento.
 * signal permite dejar de preparar nuevas imágenes cuando se cancela el trabajo del chat.
 */
export async function stageQroma(file: File, signal?: AbortSignal) {
  const { doc, embedded } = await readQromaArchive(file);
  signal?.throwIfAborted();
  // Las claves nuevas evitan pisar una imagen que ya estaba en este navegador.
  const mapping = new Map([...embedded.keys()].map((id) => [id, uid()]));
  const staged: TemplateDocument = {
    ...doc,
    id: uid(),
    revision: 0,
    layers: doc.layers.map((item) => ({
      ...item,
      assetId: item.assetId ? mapping.get(item.assetId) ?? item.assetId : null,
      maskId: item.maskId ? mapping.get(item.maskId) ?? item.maskId : null,
    })),
  };
  for (const [id, blob] of embedded) {
    // Si ya se canceló, no se empiezan más cargas de imágenes o máscaras.
    signal?.throwIfAborted();
    await assets.put(mapping.get(id)!, blob);
  }
  return staged;
}
/**
 * Lee el documento y las imágenes de un .qroma sin guardarlos.
 * Los recursos de colección que coinciden con la instalación ya están disponibles para el lienzo.
 */
export async function readQromaArchive(file: Blob) {
  if (file.size > maxArchiveBytes) throw Error("El archivo supera los 80 MB.");
  if (file.size < 22) throw Error("El archivo .qroma está incompleto.");
  let total = 0;
  const names = new Set<string>();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    /** Decide qué entradas extraer y limita su cantidad y tamaño antes de descomprimirlas. */
    filter: (entry) => {
      if (
        !/^(template\.json|assets\.json|assets\/[a-zA-Z0-9_-]{1,100})$/.test(
          entry.name,
        )
      )
        return false;
      if (names.has(entry.name) || names.size >= 402)
        throw Error(
          "El paquete contiene recursos repetidos o demasiadas entradas.",
        );
      names.add(entry.name);
      const bytes = entry.compression === 0 ? entry.size : entry.originalSize;
      total += bytes;
      if (
        total > maxArchiveContents ||
        (entry.name.startsWith("assets/") && bytes > maxImageBytes)
      )
        throw Error("El paquete es demasiado grande.");
      return true;
    },
  });
  if (!files["template.json"] || !files["assets.json"])
    throw Error(
      "El archivo .qroma no contiene el documento o el índice de imágenes.",
    );
  const parsed = documentSchema.safeParse(
    JSON.parse(strFromU8(files["template.json"])),
  );
  if (!parsed.success)
    throw Error(
      "El documento tiene capas inválidas o usa una versión incompatible.",
    );
  const doc = parsed.data;
  const types: unknown = JSON.parse(strFromU8(files["assets.json"]));
  if (!types || typeof types !== "object" || Array.isArray(types))
    throw Error("El índice de imágenes del archivo .qroma es inválido.");
  // El editor y el MCP usan estos archivos después de validar todo el paquete.
  const embedded = new Map<string, Blob>();
  for (const id of assetIds(doc)) {
    const raw = files["assets/" + id];
    const type = Object.hasOwn(types, id)
      ? (types as Record<string, unknown>)[id]
      : undefined;
    if (
      !raw ||
      typeof type !== "string" ||
      (!rasterTypes.has(type) && type !== "image/svg+xml")
    )
      throw Error("Recurso ausente o incompatible: " + id);
    // Reutilizamos un recurso de la colección solo si coincide byte por byte con el que distribuye Qroma.
    if (Object.hasOwn(bundled, id)) {
      const known = await assets.get(id);
      const bytes = new Uint8Array(await known.arrayBuffer());
      if (bytes.length === raw.length && raw.every((v, i) => v === bytes[i])) continue;
    }
    if (type === "image/svg+xml")
      throw Error(
        "El gráfico vectorial no pertenece a la colección instalada.",
      );
    const b = new Blob([new Uint8Array(raw)], { type });
    await validateRaster(b);
    embedded.set(id, b);
  }
  return { doc, embedded };
}

/**
 * Prepara un .qroma como borrador, sin escribirlo en la biblioteca.
 * Las imágenes sí se guardan, para que el lienzo pueda mostrarlas antes de Guardar plantilla.
 */
export async function stageImport(file: File) {
  const { doc, embedded } = await readQromaArchive(file);
  // Cambia las claves de las imágenes incluidas para que la copia sea independiente de otros diseños guardados.
  const mapping = new Map([...embedded.keys()].map((id) => [id, uid()]));
  const imported: TemplateDocument = {
    ...doc,
    id: uid(),
    revision: 0,
    type: doc.type === "piece" ? "piece" : "template",
    source: doc.type === "piece" ? doc.source : null,
    layers: doc.layers.map((l) => ({
      ...l,
      assetId: l.assetId ? mapping.get(l.assetId) ?? l.assetId : null,
      maskId: l.maskId ? mapping.get(l.maskId) ?? l.maskId : null,
    })),
  };
  for (const [id, blob] of embedded) await assets.put(mapping.get(id)!, blob);
  return imported;
}

/**
 * Importa un .qroma a la biblioteca local con claves de imagen nuevas.
 * Escribe primero las imágenes y después confirma el documento en IndexedDB.
 */
export async function unpack(file: File) {
  const imported = await stageImport(file);
  // Las imágenes ya quedaron en el almacén. Aquí solo se confirma el documento.
  const db = await localDatabase();
  const saved = { ...imported, revision: 1 };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["documents"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error("No se pudo importar la plantilla."));
    tx.objectStore("documents").add(saved);
  });
  return saved;
}
/** Decodifica los bytes de una imagen para el navegador y libera la dirección temporal al terminar. */
export async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Comprueba el tipo y peso del archivo y las dimensiones de la imagen decodificada antes de almacenarla. */
export async function validateRaster(file: Blob) {
  if (!rasterTypes.has(file.type) || file.size > maxImageBytes)
    throw Error("Elige un JPG, PNG o WebP de hasta 24 MB.");
  const im = await decode(file).catch(() => {
    throw Error("No se pudo leer la imagen. Elige un JPG, PNG o WebP válido.");
  });
  if (im.naturalWidth * im.naturalHeight > 50_000_000)
    throw Error("La foto supera los 50 megapíxeles.");
}
/** Valida la foto, la guarda con una clave nueva y devuelve esa clave para asociarla a una capa. */
export async function storePhoto(file: File) {
  await validateRaster(file);
  const id = uid();
  await assets.put(id, file);
  return id;
}
