import { hasBrandArtwork, techDesignOf } from "./designs";
import { localDatabase, transact } from "./database";
import { layer, uid, type LayerData, type TemplateDocument } from "./model";
import { safeAreaForDocument } from "./safeArea";
import { assets, decode, validateRaster } from "./storage";

/** Color guardado en el Brand Kit local del usuario. */
export type BrandColor = {
  id: string;
  label: string;
  hex: string;
};

/** Logo o fotografía reutilizable guardada por el usuario en IndexedDB (store assets). */
export type BrandAsset = {
  id: string;
  label: string;
  kind: "logo" | "photo";
  width: number;
  height: number;
  /** Fondo sugerido para previsualizar logos claros u oscuros dentro de la galería. */
  previewBg?: string;
};

/** Texto o aviso frecuente guardado por el usuario para insertarlo como placa editable. */
export type BrandSnippet = {
  id: string;
  label: string;
  text: string;
};

/** Colección local de identidad de marca guardada en IndexedDB. */
export type BrandKit = {
  id: "default";
  name: string;
  colors: BrandColor[];
  logos: BrandAsset[];
  photos: BrandAsset[];
  snippets: BrandSnippet[];
};

export type BrandColorTarget = "ink" | "color" | "background";

export type BrandKitPick =
  | { kind: "logo"; asset: BrandAsset }
  | { kind: "photo"; asset: BrandAsset }
  | { kind: "snippet"; snippet: BrandSnippet }
  | { kind: "color"; color: BrandColor; target: BrandColorTarget };

// Paleta neutra inicial para el selector rápido. El usuario puede editarla, borrar colores o agregar los suyos.
export const defaultBrandColors: readonly BrandColor[] = [
  { id: "color-navy", label: "Azul profundo", hex: "#0f172a" },
  { id: "color-cobalt", label: "Azul primario", hex: "#2563eb" },
  { id: "color-sky", label: "Cielo", hex: "#38bdf8" },
  { id: "color-emerald", label: "Esmeralda", hex: "#10b981" },
  { id: "color-amber", label: "Ámbar", hex: "#f59e0b" },
  { id: "color-paper", label: "Blanco frío", hex: "#f8fafc" },
];

const hexPattern = /^#[0-9a-f]{6}$/i;
const kitId = "default" as const;
const listeners = new Set<(kit: BrandKit) => void>();
let cachedKit: BrandKit | null = null;

/** Construye un Brand Kit vacío con la paleta inicial neutra. */
export function createDefaultBrandKit(): BrandKit {
  return {
    id: kitId,
    name: "Mi marca",
    colors: defaultBrandColors.map((entry) => ({ ...entry })),
    logos: [],
    photos: [],
    snippets: [],
  };
}

/** Normaliza un código hexadecimal a formato #rrggbb en minúsculas, o devuelve null si es inválido. */
export function normalizeHex(value: string): string | null {
  const trimmed = value.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return hexPattern.test(withHash) ? withHash.toLowerCase() : null;
}

/** Notifica a todos los componentes suscritos (galería y selectores de color) que el Brand Kit cambió. */
function notify(kit: BrandKit) {
  cachedKit = kit;
  for (const listener of listeners) listener(kit);
}

/** Suscribe un oyente a los cambios del Brand Kit local y devuelve la función para desuscribirse. */
export function subscribeBrandKit(listener: (kit: BrandKit) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Devuelve la copia en memoria del Brand Kit si ya se cargó, o el valor inicial por defecto. */
export function currentBrandKit(): BrandKit {
  return cachedKit ?? createDefaultBrandKit();
}

/** Lee el Brand Kit guardado en IndexedDB. Si todavía no existe, devuelve el kit inicial por defecto. */
export async function readBrandKit(): Promise<BrandKit> {
  // En pruebas unitarias sin IndexedDB (Node), devuelve el kit inicial sin fallar.
  if (typeof indexedDB === "undefined") return currentBrandKit();
  const db = await localDatabase();
  const stored = await new Promise<BrandKit | undefined>((resolve, reject) => {
    const tx = db.transaction(["brandKit"], "readonly");
    const request = tx.objectStore("brandKit").get(kitId);
    request.onsuccess = () => resolve(request.result as BrandKit | undefined);
    request.onerror = () => reject(request.error);
  });
  const kit = stored ?? createDefaultBrandKit();
  cachedKit = kit;
  return kit;
}

/** Guarda el Brand Kit completo en IndexedDB y actualiza inmediatamente la interfaz. */
export async function saveBrandKit(kit: BrandKit): Promise<BrandKit> {
  const normalized: BrandKit = {
    id: kitId,
    name: kit.name.trim().slice(0, 80) || "Mi marca",
    colors: kit.colors.slice(0, 32),
    logos: kit.logos.slice(0, 48),
    photos: kit.photos.slice(0, 96),
    snippets: kit.snippets.slice(0, 48),
  };
  await transact<void>(["brandKit"], "readwrite", (tx, done) => {
    tx.objectStore("brandKit").put(normalized);
    done(undefined);
  });
  notify(normalized);
  return normalized;
}

/** Valida una imagen PNG/WebP/JPG, mide sus dimensiones reales, la guarda en IndexedDB y la agrega al Brand Kit. */
export async function addBrandAsset(
  file: File,
  kind: "logo" | "photo",
  label?: string,
  previewBg?: string,
): Promise<{ kit: BrandKit; asset: BrandAsset }> {
  await validateRaster(file);
  const image = await decode(file);
  const id = uid();
  // Se almacena en el mismo store "assets" que el lienzo para que exportar .qroma incruste el recurso sin pasos extra.
  await assets.put(id, file);
  const fallbackName = file.name.replace(/\.[^.]+$/, "").trim() || (kind === "logo" ? "Logo" : "Imagen");
  const asset: BrandAsset = {
    id,
    label: (label?.trim() || fallbackName).slice(0, 80),
    kind,
    width: Math.max(1, image.naturalWidth),
    height: Math.max(1, image.naturalHeight),
    ...(kind === "logo" && previewBg ? { previewBg } : {}),
  };
  const current = await readBrandKit();
  const next: BrandKit = kind === "logo"
    ? { ...current, logos: [asset, ...current.logos] }
    : { ...current, photos: [asset, ...current.photos] };
  const kit = await saveBrandKit(next);
  return { kit, asset };
}

/** Retira un logo o foto del Brand Kit. No borra el binario de assets para no romper plantillas que ya lo usen. */
export async function removeBrandAsset(kind: "logo" | "photo", id: string): Promise<BrandKit> {
  const current = await readBrandKit();
  const next: BrandKit = kind === "logo"
    ? { ...current, logos: current.logos.filter((item) => item.id !== id) }
    : { ...current, photos: current.photos.filter((item) => item.id !== id) };
  return saveBrandKit(next);
}

/** Agrega un color validado a la paleta del Brand Kit. */
export async function addBrandColor(label: string, hexInput: string): Promise<BrandKit> {
  const hex = normalizeHex(hexInput);
  if (!hex) throw Error("Usa un color hexadecimal válido, por ejemplo #2563eb.");
  const current = await readBrandKit();
  const cleanLabel = label.trim().slice(0, 40) || hex.toUpperCase();
  const next: BrandKit = {
    ...current,
    colors: [...current.colors, { id: uid(), label: cleanLabel, hex }],
  };
  return saveBrandKit(next);
}

/** Elimina un color de la paleta del Brand Kit por su identificador. */
export async function removeBrandColor(id: string): Promise<BrandKit> {
  const current = await readBrandKit();
  return saveBrandKit({ ...current, colors: current.colors.filter((item) => item.id !== id) });
}

/** Agrega un texto rápido reutilizable al Brand Kit. */
export async function addBrandSnippet(label: string, text: string): Promise<BrandKit> {
  const cleanText = text.trim();
  if (!cleanText) throw Error("Escribe el texto que quieres guardar.");
  const current = await readBrandKit();
  const cleanLabel = label.trim().slice(0, 50) || cleanText.slice(0, 32);
  return saveBrandKit({
    ...current,
    snippets: [...current.snippets, { id: uid(), label: cleanLabel, text: cleanText.slice(0, 300) }],
  });
}

/** Elimina un texto rápido del Brand Kit por su identificador. */
export async function removeBrandSnippet(id: string): Promise<BrandKit> {
  const current = await readBrandKit();
  return saveBrandKit({ ...current, snippets: current.snippets.filter((item) => item.id !== id) });
}

/** Devuelve el conjunto de assetId disponibles en el Brand Kit actual para validar recetas en el navegador. */
export function brandAssetIdSet(kit: BrandKit = currentBrandKit()): Set<string> {
  return new Set([
    ...kit.logos.map(({ id }) => id),
    ...kit.photos.map(({ id }) => id),
  ]);
}

/** Ofrece solo los destinos cuyo color puede cambiarse en la capa seleccionada. */
export function brandColorTargets(item?: LayerData) {
  const targets: { id: BrandColorTarget; label: string }[] = [];
  // Las imágenes traen su propio color y los candados se respetan igual que en Propiedades.
  if (item && !item.locked && !item.assetId && item.kind !== "photo") {
    if (item.kind === "text" || item.kind === "badge" || hasBrandArtwork(item)) {
      targets.push({ id: "ink", label: `Texto de «${item.name}»` });
    }
    if (item.kind === "background" || item.kind === "badge" || item.kind === "graphic") {
      const pattern = item.kind === "graphic" && techDesignOf(item.style);
      const label = pattern ? "Trazo" : item.style === "badgeOutline" ? "Borde" : "Relleno";
      targets.push({ id: pattern ? "ink" : "color", label: `${label} de «${item.name}»` });
    }
  }
  targets.push({ id: "background", label: "Fondo sólido nuevo" });
  return targets;
}

/** Crea una capa a partir de un elemento del Brand Kit y calcula su caja inicial en píxeles del anuncio. */
export function brandKitLayer(pick: BrandKitPick, doc: TemplateDocument, kit: BrandKit = currentBrandKit()): LayerData {
  if (pick.kind === "color") {
    // Un fondo nuevo cubre el documento completo, incluso fuera de los márgenes de seguridad.
    return layer("background", `Fondo · ${pick.color.label}`, {
      width: doc.width, height: doc.height, color: pick.color.hex,
    });
  }

  const area = safeAreaForDocument(doc) ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  if (pick.kind === "logo") {
    // Conserva la proporción original del archivo y coloca el logo dentro de la esquina inferior derecha segura.
    const ratio = pick.asset.width / pick.asset.height;
    const width = Math.min(area.width * 0.29, area.height * 0.46 * ratio);
    const height = width / ratio;
    return layer("logo", pick.asset.label, {
      x: Math.round(area.x + area.width * 0.94 - width),
      y: Math.round(area.y + area.height * 0.94 - height),
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      assetId: pick.asset.id,
    });
  }

  if (pick.kind === "photo") {
    const { id, label, width, height } = pick.asset;
    // Centra la imagen con holgura en ambos ejes usando un solo factor para no deformarla.
    const scale = 0.72 * Math.min(area.width / width, area.height / height);
    return layer("photo", label, {
      x: Math.round(area.x + (area.width - width * scale) / 2),
      y: Math.round(area.y + (area.height - height * scale) / 2),
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      assetId: id,
      editable: ["asset", "crop"],
    });
  }

  // En banners la placa deja libre el extremo del logo; en vertical se centra y admite varios renglones.
  const banner = area.width > area.height * 3;
  const width = Math.max(1, Math.round(area.width * (banner ? 0.6 : 0.78)));
  const height = Math.max(1, Math.round(Math.min(area.height * 0.35, width * 0.23)));
  const primaryFill = kit.colors[0]?.hex ?? "#0f172a";
  return layer("badge", `Texto · ${pick.snippet.label}`, {
    x: Math.round(area.x + (banner ? area.width * 0.06 : (area.width - width) / 2)),
    y: Math.round(area.y + (area.height - height) * 0.7),
    width,
    height,
    text: pick.snippet.text,
    color: primaryFill,
    ink: "#f8fafc",
    style: "badgeDouble",
    font: "Montserrat",
    fontSize: Math.max(1, Math.round(height * 0.32)),
    bold: true,
    align: "center",
    editable: ["text"],
  });
}
