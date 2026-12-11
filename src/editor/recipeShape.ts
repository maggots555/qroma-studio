/**
 * Acomoda una receta casi válida al formato que Qroma guarda.
 *
 * El modelo a veces manda el tipo dentro de set, usa un estilo como kind
 * o se olvida del nombre. Esta traducción ocurre antes de validar.
 * El anuncio que sale sigue usando los mismos campos de model.ts.
 */

import {
  backgroundDesigns, badgeDesigns, brandDesigns, designLimits, photoFrames, techDesigns, textPresets,
} from "./designs";
import { diagonalBandStyles } from "./diagonals";
import { graphics, graphicStyles, isGraphicStyle } from "./graphics";
import { fontNames, kindNames, kinds, type Kind } from "./model";
import { photoSamples } from "./photoCatalog";
import { currentBrandKit } from "./brandKit";
import { foldDesignFields } from "./recipeDesignFields";
import { aliasKey, asRecord, fold } from "./recipeValues";

const layerKeys = new Set([
  "x", "y", "width", "height", "rotation", "visible", "locked", "opacity", "blend",
  "color", "ink", "text", "wordStyles", "fontSize", "font", "bold", "italic", "align",
  "assetId", "fit", "photoZoom", "focusX", "focusY", "enhanced", "reflection", "contactShadow", "shapeShadow",
  "editable", "style", "design", "connector", "clipTo",
]);
const numberKeys = new Set([
  "x", "y", "width", "height", "rotation", "opacity", "fontSize", "focusX", "focusY", "photoZoom", "contactShadow", "shapeShadow",
]);
const booleanKeys = new Set(["visible", "locked", "bold", "italic", "enhanced", "reflection"]);
// Son los campos del encuadre de la ficha. La sombra se guarda al mismo nivel, fuera de crop.
const cropFields = ["focusX", "focusY", "photoZoom"];
const photoFields = [...cropFields, "contactShadow"];

// Los pesos que usa el modelo se aproximan a las dos variantes de las fuentes del documento v1.
const regularWeights = new Set(["normal", "regular", "medium", "light", "extralight", "thin"]);
const boldWeights = new Set(["semibold", "demibold", "bold", "extrabold", "ultrabold", "black", "heavy"]);

// Un título no es un tipo de capa. Estas palabras se guardan como texto o como gráfico.
// Alias ya vistos en encargos reales. No se agregan nombres nuevos salvo que el mismo campo falle más de una vez.
const kindAliases: Record<string, Kind> = {
  background: "background", fondo: "background", bg: "background",
  photo: "photo", foto: "photo", image: "photo", imagen: "photo", picture: "photo", img: "photo",
  text: "text", texto: "text", title: "text", titulo: "text", heading: "text", headline: "text",
  subtitle: "text", subtitulo: "text", label: "text", caption: "text", cta: "text", price: "text", precio: "text",
  badge: "badge", distintivo: "badge", etiqueta: "badge", pill: "badge", sticker: "badge",
  logo: "logo", marca: "logo",
  graphic: "graphic", grafico: "graphic", shape: "graphic", forma: "graphic",
  rect: "graphic", rectangle: "graphic", rectangulo: "graphic", box: "graphic", caja: "graphic",
  icon: "graphic", icono: "graphic", circle: "graphic", circulo: "graphic",
  decoration: "graphic", decoracion: "graphic", line: "graphic", linea: "graphic",
};

const opAliases: Record<string, string> = {
  add: "add", agregar: "add", create: "add", insert: "add", nueva: "add", nuevo: "add", append: "add",
  edit: "edit", update: "edit", cambiar: "edit", modify: "edit",
  remove: "remove", delete: "remove", eliminar: "remove",
  move: "move", mover: "move",
  anchor: "anchor", anclar: "anchor", place: "anchor",
};

// La foto no se guarda como photoId. El documento usa assetId con el id del catálogo.
const assetAliases = new Set([
  "photoid", "imageid", "imgid", "pictureid", "recursoid", "logoid", "fileid", "mediaid",
  "photo", "foto", "image", "imagen", "src", "asset", "recurso", "picture", "img", "media",
]);

const alignAliases: Record<string, "left" | "center" | "right"> = {
  left: "left", izquierda: "left", start: "left",
  center: "center", centro: "center", centre: "center", middle: "center",
  right: "right", derecha: "right", end: "right",
};

/** Acepta 64 o "64px". Un texto que no es número se deja para que la validación lo nombre. */
function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const parsed = Number(value.trim().replace(/px$/i, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
}

// plain está en varios tipos. No se usa para adivinar el kind.
const styleKind = new Map<string, Kind>();
const ambiguousStyles = new Set<string>();

/** Anota a qué tipo pertenece un estilo. Si dos tipos lo comparten, se descarta. */
function ownStyle(id: string, kind: Kind) {
  const previous = styleKind.get(id);
  if (previous && previous !== kind) {
    styleKind.delete(id);
    ambiguousStyles.add(id);
    return;
  }
  if (!ambiguousStyles.has(id)) styleKind.set(id, kind);
}

// Cada estilo conocido apunta a su tipo de capa. plain se descarta porque lo comparten varios.
for (const id of graphicStyles) ownStyle(id, "graphic");
for (const id of diagonalBandStyles) ownStyle(id, "graphic");
for (const design of techDesigns) ownStyle(design.id, "graphic");
for (const design of backgroundDesigns) ownStyle(design.id, "background");
for (const design of badgeDesigns) ownStyle(design.id, "badge");
for (const design of brandDesigns) ownStyle(design.id, "logo");
for (const design of photoFrames) ownStyle(design.id, "photo");

const presets = new Map<string, (typeof textPresets)[number]>(textPresets.map((preset) => [preset.id, preset]));
const photos = new Map<string, (typeof photoSamples)[number]>(photoSamples.map((photo) => [photo.id, photo]));
/** Busca un logo guardado en el Brand Kit local por su clave. */
const brandLogoById = (id: string) => currentBrandKit().logos.find((logo) => logo.id === id);
const fonts = new Map<string, (typeof fontNames)[number]>(fontNames.map((name) => [fold(name), name]));
fonts.set("inter", "Inter Variable");
fonts.set("barlow", "Barlow Condensed");
fonts.set("courier", "Courier New");
fonts.set("atkinson", "Atkinson Hyperlegible Next");
fonts.set("bricolage", "Bricolage Grotesque");
fonts.set("ibm plex", "IBM Plex Mono");

/** Copia los campos de una capa que el modelo anidó en layer, content o props. */
function absorbNested(target: Record<string, unknown>, set: Record<string, unknown>, nested: Record<string, unknown>) {
  if (target.kind === undefined && nested.kind !== undefined) target.kind = nested.kind;
  if (target.name === undefined && typeof nested.name === "string") target.name = nested.name;
  if (target.op === undefined && typeof nested.op === "string") target.op = nested.op;
  const nestedSet = asRecord(nested.set);
  if (nestedSet) Object.assign(set, nestedSet);
  for (const [key, value] of Object.entries(nested)) {
    if (layerKeys.has(key) && set[key] === undefined) set[key] = value;
  }
}

/** Mueve al set las propiedades que el modelo dejó sueltas en el cambio. */
function hoistLayerFields(change: Record<string, unknown>, set: Record<string, unknown>) {
  for (const key of layerKeys) {
    if (change[key] !== undefined && set[key] === undefined) {
      set[key] = change[key];
      delete change[key];
    }
  }
  const position = asRecord(set.position) ?? asRecord(change.position);
  if (position) {
    if (set.x === undefined && position.x !== undefined) set.x = position.x;
    if (set.y === undefined && position.y !== undefined) set.y = position.y;
    delete set.position;
    delete change.position;
  }
}

/** Saca el id de un texto o de un objeto { id } que el modelo usó como foto. */
function assetValue(value: unknown) {
  if (typeof value === "string" && value.trim()) return value.trim();
  const record = asRecord(value);
  const id = record?.id;
  return typeof id === "string" && id.trim() ? id.trim() : undefined;
}

/**
 * Pasa photoId, imageId y los nombres parecidos a assetId.
 * Se hace antes de elegir el tipo, para que una foto no quede como gráfico.
 */
function foldAssetAliases(set: Record<string, unknown>, source: Record<string, unknown> = set) {
  for (const key of Object.keys(source)) {
    if (key === "assetId" || key === "maskId") continue;
    if (!assetAliases.has(aliasKey(key))) continue;
    const value = assetValue(source[key]);
    if (set.assetId === undefined && value) set.assetId = value;
    delete source[key];
  }
}

/** Pasa títulos, colores y recursos escritos con otro nombre al campo que guarda el documento. */
function renameSetFields(set: Record<string, unknown>) {
  for (const key of ["content", "props", "properties", "attributes"]) {
    const nested = asRecord(set[key]);
    if (!nested) continue;
    for (const [field, value] of Object.entries(nested)) {
      if (layerKeys.has(field) && set[field] === undefined) set[field] = value;
    }
    delete set[key];
  }
  const textAlias = ["title", "titulo", "label", "caption", "headline", "content", "value"]
    .map((key) => set[key])
    .find((value) => typeof value === "string");
  if (set.text === undefined && typeof textAlias === "string") set.text = textAlias;
  for (const key of ["title", "titulo", "label", "caption", "headline"]) delete set[key];
  if (typeof set.content === "string") delete set.content;

  foldAssetAliases(set);

  if (set.color === undefined) {
    const color = ["fill", "backgroundColor", "colour"].map((key) => set[key]).find((value) => typeof value === "string");
    if (typeof color === "string") set.color = color;
  }
  for (const key of ["fill", "backgroundColor", "colour"]) delete set[key];
}

/** Convierte un peso numérico o escrito al valor de negrita que entiende la capa. */
function boldFromWeight(value: unknown) {
  const numeric = typeof value === "string" ? Number(value) : value;
  // 550 está a la misma distancia de las dos variantes disponibles, 400 y 700.
  if (typeof numeric === "number" && numeric >= 1 && numeric <= 1000) return numeric >= 550;
  if (typeof value !== "string") return undefined;
  const name = aliasKey(value).replace(/\s/g, "");
  if (regularWeights.has(name)) return false;
  if (boldWeights.has(name)) return true;
  return undefined;
}

/** Traduce familia, tamaño y peso en altas y ediciones. Los campos ya escritos en formato Qroma tienen prioridad. */
function foldTypographyAliases(set: Record<string, unknown>) {
  // Un preset puede rellenar los campos ausentes después. Primero se respetan las preferencias de la receta.
  if (set.font === undefined) {
    const font = ["fontFamily", "fontName", "family"].map((key) => set[key]).find((value) => typeof value === "string");
    if (typeof font === "string") set.font = font;
  }
  for (const key of ["fontFamily", "fontName", "family", "size", "font_size"]) {
    if (key === "size" || key === "font_size") {
      if (set.fontSize === undefined && set[key] !== undefined) set.fontSize = set[key];
    }
    delete set[key];
  }
  const bold = boldFromWeight(set.fontWeight);
  // Deja el peso desconocido para que la validación lo nombre si tampoco se indicó bold.
  if (set.bold === undefined && bold !== undefined) set.bold = bold;
  if (set.bold !== undefined) delete set.fontWeight;
}

/**
 * Elige un kind real. Si el modelo puso un estilo, una foto o un preset,
 * lo guarda en el campo que le corresponde y devuelve el tipo de capa.
 */
function resolveKind(raw: unknown, set: Record<string, unknown>) {
  const token = typeof raw === "string" ? raw.trim() : "";
  const folded = token ? fold(token) : "";
  if (kinds.includes(token as Kind)) return token as Kind;

  const owned = styleKind.get(token);
  if (owned) {
    if (set.style === undefined) set.style = token;
    return owned;
  }

  const preset = presets.get(token) ?? [...presets.values()].find((item) => fold(item.id) === folded || fold(item.label) === folded);
  if (preset) {
    if (set.font === undefined) set.font = preset.font;
    if (set.bold === undefined) set.bold = preset.bold;
    const design = asRecord(set.design) ?? {};
    if (design.tracking === undefined) design.tracking = preset.tracking;
    if (design.leading === undefined) design.leading = preset.leading;
    set.design = design;
    return "text" as const;
  }

  const photo = photos.get(token);
  if (photo) {
    if (set.assetId === undefined) set.assetId = photo.id;
    if (set.name === undefined) set.name = photo.label;
    return "photo" as const;
  }
  const logo = brandLogoById(token);
  if (logo) {
    if (set.assetId === undefined) set.assetId = logo.id;
    if (set.name === undefined) set.name = logo.label;
    return "logo" as const;
  }
  if (kindAliases[folded]) return kindAliases[folded];

  if (typeof set.text === "string" && set.text.trim()) return "text" as const;
  if (typeof set.assetId === "string" && brandLogoById(set.assetId)) return "logo" as const;
  if (typeof set.assetId === "string") return "photo" as const;
  if (typeof set.style === "string" && styleKind.has(set.style)) return styleKind.get(set.style)!;
  return "graphic" as const;
}

/** Inventa un nombre solo cuando el modelo no escribió uno. El texto visible gana. */
function resolveName(change: Record<string, unknown>, originalKind: unknown, set: Record<string, unknown>, kind: Kind, index: number) {
  if (typeof change.name === "string" && change.name.trim()) return change.name.trim().slice(0, 160);
  if (typeof set.name === "string" && set.name.trim()) return set.name.trim().slice(0, 160);
  if (typeof set.text === "string" && set.text.trim()) {
    const line = set.text.split("\n").map((item) => item.trim()).find(Boolean);
    if (line) return line.slice(0, 48);
  }
  if (typeof set.style === "string" && isGraphicStyle(set.style)) return graphics[set.style].name;
  if (typeof originalKind === "string" && originalKind.trim()) {
    const token = originalKind.trim();
    const known = kinds.includes(token as Kind) || Boolean(kindAliases[fold(token)]) || styleKind.has(token) || presets.has(token);
    if (!known && !photos.has(token) && !brandLogoById(token)) return token.slice(0, 160);
  }
  // El lienzo en blanco ya trae una capa llamada Fondo. Un fondo nuevo no debe repetir ese nombre.
  if (kind === "background") return "Fondo nuevo";
  const label = kindNames[kind];
  return index === 0 ? label : `${label} ${index + 1}`;
}

/** Convierte un interlineado a un factor del tamaño de letra dentro del rango del inspector. */
function leadingFactor(value: unknown, fontSize: unknown) {
  const unit = typeof value === "string" ? value.trim().toLowerCase() : "";
  const percent = unit.endsWith("%");
  const pixels = unit.endsWith("px");
  const amount = asNumber(percent ? unit.slice(0, -1) : value);
  if (amount === undefined || amount <= 0) return undefined;

  const { min, max } = designLimits.leading;
  const size = asNumber(fontSize);
  const pixelRatio = size !== undefined && size > 0 ? amount / size : undefined;
  let ratio = amount;
  if (percent) {
    ratio = amount / 100;
  } else if (pixels) {
    // Los píxeles requieren una referencia explícita de tamaño de letra en el mismo cambio.
    if (pixelRatio === undefined) return undefined;
    ratio = pixelRatio;
  } else if (amount > max) {
    // Si faltó la unidad, primero intenta píxeles con la letra indicada y luego un porcentaje plausible.
    if (pixelRatio !== undefined && pixelRatio >= min && pixelRatio <= max) ratio = pixelRatio;
    else if (amount / 100 >= min && amount / 100 <= max) ratio = amount / 100;
  }
  // Cuando el factor solicitado rebasa el control, usa su valor válido más cercano.
  return Math.max(min, Math.min(max, ratio));
}

/** Acomoda los nombres de CSS y guarda el interlineado y la alineación en los campos de Qroma. */
function foldTextFields(set: Record<string, unknown>) {
  const design = asRecord(set.design) ?? {};
  const leading = design.leading === undefined ? (set.lineHeight ?? set.line_height ?? set["line-height"]) : design.leading;
  if (leading !== undefined) {
    // Un interlineado canónico gana al alias. Un dato ilegible sigue visible para la validación.
    design.leading = leadingFactor(leading, set.fontSize) ?? leading;
    set.design = design;
    delete set.lineHeight;
    delete set.line_height;
    delete set["line-height"];
  }
  const align = set.textAlign ?? set.text_align ?? set["text-align"];
  if (set.align === undefined && align !== undefined) set.align = align;
  delete set.textAlign;
  delete set.text_align;
  delete set["text-align"];
}

/** Copia los valores de encuadre de una ficha a los campos directos de la capa. */
function foldPhotoCrop(source: Record<string, unknown>, set: Record<string, unknown>) {
  const crop = asRecord(source.crop);
  if (!crop) return;
  // Si llegan claves ajenas a la ficha, la validación de la receta conserva el aviso sobre crop.
  if (Object.keys(crop).some((key) => !cropFields.includes(key))) return;
  for (const field of cropFields) {
    // Un campo directo expresa un ajuste explícito y tiene prioridad sobre la sugerencia del catálogo.
    if (set[field] === undefined && crop[field] !== undefined) set[field] = crop[field];
  }
  delete source.crop;
}

/** Acomoda los campos de foto que llegaron junto a op y conserva los valores directos de set. */
function foldPhotoFields(change: Record<string, unknown>, set: Record<string, unknown>) {
  // Los valores directos tienen prioridad y las sugerencias de encuadre completan lo que falta.
  for (const field of photoFields) {
    if (set[field] === undefined && change[field] !== undefined) set[field] = change[field];
    delete change[field];
  }
  foldPhotoCrop(set, set);
  foldPhotoCrop(change, set);
}

/** Convierte números, porcentajes de opacidad y nombres de fuente cercanos a los de la biblioteca. */
function coerceSet(set: Record<string, unknown>) {
  foldDesignFields(set);
  foldTextFields(set);
  for (const key of numberKeys) {
    if (set[key] === undefined) continue;
    const parsed = asNumber(set[key]);
    if (parsed !== undefined) set[key] = parsed;
  }
  // El modelo a veces manda 80 queriendo decir 80 %. El documento guarda de 0 a 1.
  for (const key of ["opacity", "focusX", "focusY"] as const) {
    const value = set[key];
    if (typeof value === "number" && value > 1 && value <= 100) set[key] = value / 100;
  }
  // El deslizador muestra un porcentaje. Un entero entre 2 y 100 en la receta es ese mismo porcentaje, no una fuerza de 55.
  for (const key of ["contactShadow", "shapeShadow"] as const) {
    const shadow = set[key];
    if (typeof shadow === "number" && shadow > 1 && shadow <= 100 && Number.isInteger(shadow)) {
      set[key] = shadow / 100;
    }
  }
  for (const key of booleanKeys) {
    if (set[key] === "true") set[key] = true;
    if (set[key] === "false") set[key] = false;
  }
  if (typeof set.font === "string" && !fontNames.includes(set.font as (typeof fontNames)[number])) {
    const mapped = fonts.get(fold(set.font));
    if (mapped) set.font = mapped;
  }
  if (typeof set.align === "string") {
    const mapped = alignAliases[fold(set.align)];
    if (mapped) set.align = mapped;
  }
  if (typeof set.fit === "string") {
    const fitted = fold(set.fit);
    if (fitted === "cover" || fitted === "cubrir") set.fit = "cover";
    if (fitted === "contain" || fitted === "contener") set.fit = "contain";
  }
}

/** Traduce un cambio suelto a add, edit o la operación que ya traía. */
function normalizeChange(change: unknown, index: number) {
  const raw = asRecord(change);
  if (!raw) return change;
  const next = { ...raw };
  const set = asRecord(next.set) ? { ...asRecord(next.set)! } : {};
  const layer = asRecord(next.layer);
  const explicitlyAdding = typeof next.op === "string" && opAliases[fold(next.op)] === "add";
  // Un objeto { id } identifica una capa existente. Conserva esa clave igual que un nombre de capa.
  const hasLayerReference = typeof next.layer === "string" ||
    (!explicitlyAdding && layer !== null && Object.keys(layer).length === 1 && typeof layer.id === "string");

  for (const key of ["layer", "content", "props", "properties", "attributes"]) {
    const nested = asRecord(next[key]);
    // Desarma los objetos que agrupan propiedades del cambio y conserva las referencias por id.
    if (!nested || (key === "layer" && hasLayerReference)) continue;
    absorbNested(next, set, nested);
    foldAssetAliases(set, nested);
    delete next[key];
  }
  // photoId puede venir en el cambio o en set, y tanto en un add como en un edit.
  foldAssetAliases(set);
  foldAssetAliases(set, next);

  const hinted = typeof next.op === "string" ? opAliases[fold(next.op)] ?? next.op : undefined;
  // Sin op, una referencia a una capa existente indica un edit. Lo demás se trata como un add.
  const adding = hinted === "add" || (hinted === undefined && !hasLayerReference);
  if (adding && next.kind === undefined && set.kind !== undefined) next.kind = set.kind;
  if (adding && next.name === undefined && typeof set.name === "string") next.name = set.name;
  // kind, id y maskId no se guardan dentro de set. name sí puede renombrar un edit.
  delete set.kind;
  delete set.id;
  delete set.maskId;
  delete set.op;
  if (adding) delete set.name;

  if (adding) {
    hoistLayerFields(next, set);
    renameSetFields(set);
  }
  // Los campos de foto solo se acomodan al crear o editar. El paso retouch conserva su esquema de acciones.
  if (adding || hinted === "edit" || hinted === undefined) {
    foldTypographyAliases(set);
    foldPhotoFields(next, set);
  }
  if (adding) {
    const originalKind = next.kind;
    const kind = resolveKind(originalKind, set);
    next.op = "add";
    next.kind = kind;
    next.name = resolveName(next, originalKind, set, kind, index);
  } else if (hinted) {
    next.op = hinted;
    // Un edit a veces trae name en vez de layer. name suelto no es un campo del cambio.
    if (["edit", "remove", "move", "style-word", "retouch", "anchor", "connect"].includes(hinted)
      && !hasLayerReference && typeof next.name === "string") {
      next.layer = next.name;
      delete next.name;
    }
    if (hinted === "anchor") {
      // El modelo a veces mete el destino dentro de set. La operación los lee en el cambio.
      for (const key of ["to", "word", "side", "gap", "place", "fit"] as const) {
        if (next[key] === undefined && set[key] !== undefined) {
          next[key] = set[key];
          delete set[key];
        }
      }
      const sides: Record<string, string> = {
        left: "left", right: "right", top: "top", bottom: "bottom", center: "center",
        izquierda: "left", derecha: "right", arriba: "top", abajo: "bottom", centro: "center",
      };
      const places: Record<string, string> = {
        outside: "outside", inside: "inside", fuera: "outside", dentro: "inside",
      };
      if (typeof next.side === "string" && sides[fold(next.side)]) next.side = sides[fold(next.side)];
      if (typeof next.place === "string" && places[fold(next.place)]) next.place = places[fold(next.place)];
    }
  } else if (hasLayerReference) {
    next.op = "edit";
  }

  coerceSet(set);
  if (Object.keys(set).length) next.set = set;
  // style-word usa null para quitar todos los ajustes de esa palabra.
  else if (!(next.op === "style-word" && raw.set === null)) delete next.set;
  // kind solo identifica una capa nueva. En un edit no cambia nada y el formato estricto rechazaría la receta.
  if (next.op !== "add") delete next.kind;
  return next;
}

/** Completa base y changes cuando el modelo mandó el tamaño en la raíz o una sola capa. */
function normalizeBase(recipe: Record<string, unknown>) {
  const base = asRecord(recipe.base);
  if (!base) {
    const width = asNumber(recipe.width);
    const height = asNumber(recipe.height);
    if (width && height) recipe.base = { type: "blank", width: Math.round(width), height: Math.round(height) };
    return;
  }
  const next = { ...base };
  const type = typeof next.type === "string" ? fold(next.type) : "";
  if (["empty", "nuevo", "new", "blanco", "blank"].includes(type)) next.type = "blank";
  if (!next.type && (next.width !== undefined || next.height !== undefined)) next.type = "blank";
  if (next.type === "blank") {
    const width = asNumber(next.width);
    const height = asNumber(next.height);
    if (width) next.width = Math.round(width);
    if (height) next.height = Math.round(height);
  }
  recipe.base = next;
}

/**
 * Devuelve la misma receta con add, kind y name donde Qroma los espera.
 * No inventa campos que el documento no guarda: un campo desconocido sigue rechazándose.
 */
export function normalizeRecipe(input: unknown) {
  const recipe = asRecord(input);
  if (!recipe) return input;
  const next = { ...recipe };
  if (typeof next.name !== "string" || !next.name.trim()) next.name = "Anuncio";
  normalizeBase(next);
  let changes: unknown = next.changes;
  if (!Array.isArray(changes) && Array.isArray(next.layers)) {
    changes = next.layers;
    delete next.layers;
  }
  if (asRecord(changes)) changes = [changes];
  if (Array.isArray(changes)) {
    let added = 0;
    next.changes = changes.map((change) => {
      const normalized = normalizeChange(change, added);
      if (asRecord(normalized)?.op === "add") added += 1;
      return normalized;
    });
  }
  return next;
}
