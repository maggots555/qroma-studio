import { z, ZodError } from "zod";
import type { AgentArchive } from "./agentArchive";
import { arcSettings } from "./arcGeometry";
import {
  connectorEndpointPatch, connectorIsAttached, isConnector, isConnectorTarget, patchConnectorStyle, updateConnectorReferences,
} from "./connectors";
import { arcNote, ringNote, shapeNotes } from "./shapeNotes";
import {
  backgroundDesigns, backgroundPalettes, badgeDesigns, brandDesigns, photoFrames,
  techDesigns, techDesignOf, techPlacement, textPresets,
} from "./designs";
import { diagonalDesigns } from "./diagonals";
import { graphics, graphicPlacement, isGraphicStyle } from "./graphics";
import { ensureDocumentFonts } from "./fonts";
import { arrangeLayerPositions, layerSelectionBounds } from "./layerLayout";
import { anchorLayerPatch } from "./textMeasure";
import {
  captureLayerGroup, createLayerGroup, insertGroupBlock, removeLayerFromDocument,
  renameLayerGroup, transformLayerGroup, ungroupLayers, updateClipReferences,
} from "./layerGroups";
import {
  assetIds, blank, copyTemplate, documentSchema, fontNames, groupNameSchema, layer, layerSchema, paletteSchema, resizeCanvas, uid, wordStyleSchema,
  type LayerData, type TemplateDocument,
} from "./model";
import { clearLightBackground, paintMask, prepareRetouch, retouchLimits } from "./photoRetouch";
import { photoSamples } from "./photoCatalog";
import { bundled, presets } from "./presets";
import { missingLayerError } from "./missingLayer";
import { rememberPalette } from "./paletteAgreement";
import { normalizeRecipe } from "./recipeShape";
import { toBlob } from "./Scene";
import { brandAssetIdSet, currentBrandKit } from "./brandKit";
import { safeAreaForDocument } from "./safeArea";
import { assets } from "./storage";
import { styleWord } from "./wordStyles";
import { changeLayerFont, italicFontNames } from "./typography";
import { patchBadgeDesign } from "./gradientFill";
import { resolveRecipeGradient } from "./recipeDesignFields";

// Carga las plantillas una vez y registra las diagonales SVG que sus capas usan como imágenes.
const templates = presets();
const layerName = layerSchema.shape.name.min(1);
// Las recetas anteriores usan nombres. Una clave permite distinguir capas con el mismo nombre al abrir un archivo.
const layerRef = z.union([layerName, z.strictObject({ id: layerSchema.shape.id })]);
// El agente modifica los campos del editor. Qroma asigna claves y resuelve clipTo por nombre o { id }.
const layerProperties = layerSchema.omit({ id: true, kind: true, maskId: true, clipTo: true }).extend({
  clipTo: layerRef.nullable().optional().describe("Nombre o { id } de la capa marco que recorta esta capa a su interior, o null para quitar el recorte."),
}).partial().strict();
const axis = z.enum(["x", "y"]);
const coordinate = z.number().min(0).max(1);
// X e Y señalan la esquina superior izquierda del grupo. La escala es un factor, con 1 como tamaño actual.
const placement = { x: z.number().optional(), y: z.number().optional(), scale: z.number().positive().optional() };
const retouchAction = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("clear-light"),
    tolerance: z.number().int().min(retouchLimits.tolerance.min).max(retouchLimits.tolerance.max),
  }),
  z.strictObject({
    op: z.literal("brush"),
    mode: z.enum(["erase", "restore"]),
    diameter: z.number().int().min(retouchLimits.brush.min).max(retouchLimits.brush.max),
    points: z.array(z.strictObject({ x: coordinate, y: coordinate })).min(1).max(500),
  }),
]);

// La receta aplica cambios en orden sobre una copia. Las medidas del anuncio usan los límites del documento v1.
const compositionSchema = z.strictObject({
  name: z.string().min(1).max(160),
  base: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("template"), id: documentSchema.shape.id }),
    z.strictObject({ type: z.literal("blank"), width: documentSchema.shape.width, height: documentSchema.shape.height }),
    z.strictObject({ type: z.literal("qroma"), path: z.string().min(1).describe("Ruta local del archivo .qroma de origen.") }),
    z.strictObject({ type: z.literal("current") }).describe("Continúa a partir del diseño actualmente abierto en el lienzo."),
  ]),
  size: z.strictObject({ width: documentSchema.shape.width, height: documentSchema.shape.height }).optional(),
  changes: z.array(z.discriminatedUnion("op", [
    z.strictObject({ op: z.literal("edit"), layer: layerRef, set: layerProperties }),
    z.strictObject({
      op: z.literal("style-word"), layer: layerRef, index: wordStyleSchema.shape.index,
      set: z.strictObject({
        ink: wordStyleSchema.shape.ink.nullable(),
        bold: wordStyleSchema.shape.bold.nullable(),
        italic: wordStyleSchema.shape.italic.nullable().describe("true activa cursiva, false deja la palabra recta y null hereda el estilo de la capa."),
        fontSize: wordStyleSchema.shape.fontSize.nullable(),
        highlight: wordStyleSchema.shape.highlight.nullable().describe("Color hex de la pastilla detrás de esta palabra, o null para quitarla."),
        shadowColor: wordStyleSchema.shape.shadowColor.nullable().describe("Color hex de sombra para esta palabra, \"none\" para apagarla sobre una pastilla, o null para heredar la de la capa."),
      }).nullable().describe("Ajustes de la palabra. Usa null para restaurar toda la palabra o una propiedad."),
    }),
    z.strictObject({ op: z.literal("add"), kind: layerSchema.shape.kind, name: layerName, set: layerProperties.optional() }),
    z.strictObject({ op: z.literal("remove"), layer: layerRef }),
    z.strictObject({ op: z.literal("move"), layer: layerRef, index: z.number().int().min(0) }),
    z.strictObject({ op: z.literal("align"), layers: z.array(layerRef).min(2).max(200), axis, fraction: z.union([z.literal(0), z.literal(0.5), z.literal(1)]) }),
    z.strictObject({ op: z.literal("distribute"), layers: z.array(layerRef).min(3).max(200), axis }),
    z.strictObject({
      op: z.literal("anchor"),
      layer: layerRef,
      to: layerRef,
      word: z.number().int().min(0).max(9999).optional()
        .describe("Índice de la palabra desde cero. Solo cuando la referencia es texto."),
      side: z.enum(["left", "right", "top", "bottom", "center"])
        .describe("Lado de la referencia. center solo vale con place inside y centra las dos cajas."),
      place: z.enum(["outside", "inside"]).optional()
        .describe("outside deja la capa junto al borde. inside la mete y usa gap como margen. Si se omite, queda por fuera."),
      gap: z.number().min(0).max(8192)
        .describe("Píxeles del anuncio. Por fuera separa los bordes. Por dentro es el margen. Con center solo aplica si fit es true."),
      fit: z.boolean().optional()
        .describe("Solo con place inside y side center: además de centrar, ajusta width y height al tamaño interior (descontando gap)."),
    }).superRefine((change, ctx) => {
      // center por fuera no tiene un borde de referencia y fit solo existe al centrar por dentro.
      if (change.side === "center" && change.place !== "inside") {
        ctx.addIssue({ code: "custom", message: "center solo se usa con place inside.", path: ["side"] });
      }
      if (change.fit && (change.place !== "inside" || change.side !== "center")) {
        ctx.addIssue({ code: "custom", message: "fit solo se usa con place inside y side center.", path: ["fit"] });
      }
    }),
    z.strictObject({
      op: z.literal("connect"),
      layer: layerRef,
      end: z.enum(["start", "end"]).describe("Extremo del conector que se va a colocar."),
      to: layerRef.optional().describe("Capa que seguirá el extremo. Omite to para dejarlo libre."),
      x: z.number().min(-1e9).max(1e9).describe("Posición horizontal. Con to usa 0 a 1 de su caja. Sin to usa píxeles del anuncio."),
      y: z.number().min(-1e9).max(1e9).describe("Posición vertical. Con to usa 0 a 1 de su caja. Sin to usa píxeles del anuncio."),
    }),
    z.strictObject({ op: z.literal("retouch"), layer: layerRef, actions: z.array(retouchAction).min(1).max(32) }),
    z.strictObject({ op: z.literal("group"), name: groupNameSchema, layers: z.array(layerRef).min(2).max(200) }),
    z.strictObject({ op: z.literal("rename-group"), group: groupNameSchema, name: groupNameSchema }),
    z.strictObject({ op: z.literal("ungroup"), group: groupNameSchema }),
    z.strictObject({ op: z.literal("transform-group"), group: groupNameSchema, ...placement }),
    z.strictObject({ op: z.literal("duplicate-group"), group: groupNameSchema, name: groupNameSchema.optional(), ...placement }),
    z.strictObject({
      op: z.literal("insert-group"), template: documentSchema.shape.id, group: groupNameSchema,
      name: groupNameSchema.optional(), ...placement,
    }),
  ])).max(400),
  palette: paletteSchema.nullable().optional()
    .describe("Acuerdo de 2 a 5 colores y 1 o 2 fuentes. null lo quita. Si se omite, se conserva."),
});

type Change = z.infer<typeof compositionSchema>["changes"][number];

/** Busca la plantilla incluida por su clave estable y muestra un error que permite corregir la receta. */
function template(id: string) {
  const source = templates.find((entry) => entry.id === id);
  if (!source) throw Error(`Plantilla «${id}» desconocida. Consulta el catálogo de Qroma.`);
  return source;
}

/** Devuelve la biblioteca y los ajustes iniciales, o una plantilla con sus capas y márgenes. */
export function compositionCatalog(id?: string) {
  if (id !== undefined) {
    const doc = template(id);
    return { ...doc, safeArea: safeAreaForDocument(doc) ?? null };
  }
  const circularDefaults = arcSettings();
  const kit = currentBrandKit();
  return {
    // Lista los grupos por nombre para que una receta pueda insertar uno directamente desde el catálogo.
    templates: templates.map(({ id, name, width, height, groups }) => ({
      id, name, width, height, ...(groups?.length && { groups: groups.map((group) => group.name) }),
    })),
    images: [
      ...photoSamples.map(({ id, label }) => ({ id, label, kind: "photo" })),
      ...kit.logos.map(({ id, label, width, height }) => ({ id, label, kind: "logo", width, height, source: "brandKit" })),
      ...kit.photos.map(({ id, label, width, height }) => ({ id, label, kind: "photo", width, height, source: "brandKit" })),
    ],
    fonts: fontNames,
    italicFonts: italicFontNames,
    styles: {
      background: backgroundDesigns, photo: photoFrames, badge: badgeDesigns, logo: brandDesigns,
      text: [{ id: "plain", label: "Texto" }],
      graphic: [
        ...Object.entries(graphics).map(([id, { name, group }]) => ({
          id, label: name, group,
          ...(shapeNotes[id] && { note: shapeNotes[id] }),
          // El catálogo muestra qué valores de design corresponden a cada forma circular.
          ...(id === "arc" && {
            designDefaults: circularDefaults,
            description: arcNote,
            note: arcNote,
          }),
          ...(id === "ring" && {
            designDefaults: { arcThickness: circularDefaults.arcThickness },
            description: ringNote,
            note: ringNote,
          }),
        })),
        ...techDesigns,
        ...diagonalDesigns.map((design) => ({ id: design.id, label: design.name })),
      ],
    },
    backgroundPalettes,
    textPresets,
    brandKit: {
      name: kit.name,
      colors: kit.colors.map(({ label, hex }) => ({ label, hex })),
      logos: kit.logos.map(({ id, label, width, height }) => ({ id, label, width, height })),
      photos: kit.photos.map(({ id, label, width, height }) => ({ id, label, width, height })),
      snippets: kit.snippets.map(({ label, text }) => ({ label, text })),
    },
    schema: z.toJSONSchema(compositionSchema, { io: "input" }),
  };
}

/** Identifica una capa por nombre único o por la clave que aparece en el documento abierto. */
function findLayer(layers: readonly LayerData[], reference: z.infer<typeof layerRef>) {
  if (typeof reference !== "string") {
    const found = layers.find((entry) => entry.id === reference.id);
    if (!found) throw Error(missingLayerError(layers, `con id «${reference.id}»`));
    return found;
  }
  const found = layers.filter((entry) => entry.name === reference);
  if (found.length !== 1) {
    throw Error(found.length
      ? `El nombre «${reference}» está repetido. Selecciona la capa con { id }.`
      : missingLayerError(layers, `«${reference}»`));
  }
  return found[0];
}

/** Encuentra un grupo por el nombre que devuelve el catálogo o que creó una operación anterior. */
function findGroup(doc: TemplateDocument, name: string) {
  const group = doc.groups?.find((item) => item.name === name);
  if (!group) throw Error("No existe el grupo «" + name + "».");
  return group;
}

/** Aplica las operaciones de grupo. Los recursos y la geometría se comparten con el editor. */
function applyGroupChange(doc: TemplateDocument, change: Extract<Change, { op: "group" | "rename-group" | "ungroup" |
  "transform-group" | "duplicate-group" | "insert-group" }>): TemplateDocument {
  // Los nombres explícitos deben distinguir un grupo nuevo de los que seguirán en la receta.
  if ("name" in change && change.op !== "rename-group" && doc.groups?.some(({ name }) => name === change.name)) {
    throw Error("Ya existe un grupo con ese nombre.");
  }
  if (change.op === "group") {
    return createLayerGroup(doc, change.layers.map((name) => findLayer(doc.layers, name).id), change.name).document;
  }
  const source = change.op === "insert-group" ? template(change.template) : doc;
  const group = findGroup(source, change.group);
  if (change.op === "rename-group") return renameLayerGroup(doc, group, change.name);
  if (change.op === "ungroup") return ungroupLayers(doc, group);
  if (change.op === "transform-group") return transformLayerGroup(doc, group, change);

  const block = captureLayerGroup(source, group);
  if (change.name) block.name = change.name;
  const { x, y, scale } = change;
  // Una copia local se desplaza 12 px para que se distinga. Un bloque de catálogo se centra si no se indica posición.
  const origin = change.op === "duplicate-group" ? layerSelectionBounds(block.layers) : null;
  const placement = origin
    ? { x: x ?? origin.x + 12, y: y ?? origin.y + 12, scale }
    : x !== undefined || y !== undefined || scale !== undefined ? { x, y, scale } : undefined;
  return insertGroupBlock(doc, block, placement).document;
}

/** Acepta los recursos del catálogo y las imágenes que se validaron en el archivo de origen. */
function checkAsset(assetId: string | null, embeddedIds: ReadonlySet<string> | undefined) {
  if (assetId !== null && !Object.hasOwn(bundled, assetId) && !embeddedIds?.has(assetId)) {
    throw Error(`El recurso «${assetId}» no pertenece a la biblioteca de Qroma.`);
  }
}

/** Resuelve la referencia `clipTo` de una receta (nombre o `{ id }`) a la clave interna de la capa marco, u omite el campo con `null`. */
function resolveRecipeClip(layers: readonly LayerData[], set: z.infer<typeof layerProperties>): Partial<LayerData> {
  if (!("clipTo" in set)) return set as Partial<LayerData>;
  const { clipTo, ...rest } = set;
  return { ...rest, clipTo: clipTo ? findLayer(layers, clipTo).id : undefined };
}

/** Toma la geometría del estilo y conserva el nombre que pidió la receta para referirse a la capa. */
function addLayer(doc: TemplateDocument, { kind, name, set }: Extract<Change, { op: "add" }>) {
  const { width, height } = doc;
  const properties = resolveRecipeGradient({ kind, style: "plain" }, set ? resolveRecipeClip(doc.layers, set) : {});
  const style = properties.style;
  const pattern = style && techDesignOf(style);
  return layer(kind, name, {
    ...(kind === "background" && { width, height }),
    ...(kind === "graphic" && style && isGraphicStyle(style) && graphicPlacement(style, width, height)),
    ...(kind === "graphic" && pattern && techPlacement(pattern, width, height)),
    name, ...properties,
  });
}

/** Crea una máscara de retoque con los pinceles de Qroma y la guarda junto a la foto original. */
async function retouchLayer(
  item: LayerData,
  actions: Extract<Change, { op: "retouch" }>["actions"],
  embeddedIds: ReadonlySet<string> | undefined,
) {
  if (item.kind !== "photo" || !item.assetId) throw Error("El retoque requiere una foto con imagen.");
  checkAsset(item.assetId, embeddedIds);
  const work = await prepareRetouch(item.assetId, item.maskId);
  const { width, height } = work.mask.canvas;
  for (const action of actions) {
    if (action.op === "clear-light") {
      clearLightBackground(work, action.tolerance);
    } else {
      // Los puntos de la receta son proporciones de la foto original. El pincel trabaja en píxeles de la máscara.
      const points = action.points.map(({ x, y }) => ({ x: x * width, y: y * height }));
      for (const [index, point] of points.entries()) {
        paintMask(work.mask, action.mode, action.diameter, point, points[index - 1]);
      }
    }
  }
  const maskId = uid();
  await assets.put(maskId, await toBlob(work.mask.canvas));
  item.maskId = maskId;
}

/** Aplica un paso sobre la copia con las mismas capas y acciones de alineación que usa el editor. */
async function applyChange(doc: TemplateDocument, change: Change, embeddedIds: ReadonlySet<string> | undefined) {
  const { layers } = doc;
  if (change.op === "group" || change.op === "rename-group" || change.op === "ungroup" ||
      change.op === "transform-group" || change.op === "duplicate-group" || change.op === "insert-group") {
    Object.assign(doc, applyGroupChange(doc, change));
    return;
  }
  if (change.op === "add") {
    // Como en el editor, los fondos nuevos van debajo del contenido y las demás capas encima.
    if (layers.length >= 200) throw Error("Se alcanzó el máximo de 200 capas.");
    const index = change.kind === "background" ? layers.findLastIndex(({ kind }) => kind === "background") + 1 : layers.length;
    layers.splice(index, 0, addLayer(doc, change));
    return;
  }
  if (change.op === "align" || change.op === "distribute") {
    const selected = change.layers.map((name) => findLayer(layers, name));
    if (new Set(selected).size !== selected.length) throw Error("Selecciona capas distintas para acomodarlas.");
    if (selected.some(({ locked }) => locked)) throw Error("Desbloquea las capas antes de acomodarlas.");
    if (selected.some(connectorIsAttached)) throw Error("Alinea las capas de referencia o libera los extremos del conector.");
    const action = change.op === "align"
      ? { kind: "align" as const, axis: change.axis, fraction: change.fraction }
      : { kind: "distribute" as const, axis: change.axis };
    const positions = new Map(arrangeLayerPositions(selected, action).map((position) => [position.id, position]));
    for (const item of selected) {
      const position = positions.get(item.id);
      if (position) Object.assign(item, { x: position.x, y: position.y });
    }
    return;
  }
  const item = findLayer(layers, change.layer);
  // Una capa que venía bloqueada requiere desbloqueo explícito antes de cambiar su diseño.
  if (item.locked && !(change.op === "edit" && change.set.locked === false)) {
    throw Error(`Desbloquea la capa «${item.name}» con locked: false.`);
  }
  const index = layers.indexOf(item);
  switch (change.op) {
    case "edit": {
      // Resuelve el relleno y el marco de recorte con el tipo real de capa antes de validar compatibilidad.
      const set = resolveRecipeGradient(item, resolveRecipeClip(layers, change.set));
      const { font } = set;
      const fontPatch = font !== undefined && font !== item.font ? changeLayerFont(item, font) : {};
      const design = patchBadgeDesign(item, set);
      const next = patchConnectorStyle(item, {
        ...fontPatch,
        ...set,
        ...("assetId" in set && set.assetId !== item.assetId && { maskId: null }),
        ...(design && { design }),
      });
      doc.layers = updateClipReferences(updateConnectorReferences(layers, item, next), item, next);
      break;
    }
    case "style-word":
      // La operación guarda la apariencia sobre el texto actual sin repartir el título en varias capas.
      item.wordStyles = styleWord(item, change.index, change.set);
      break;
    case "remove":
      Object.assign(doc, removeLayerFromDocument(doc, item.id));
      break;
    case "move":
      if (change.index >= layers.length) throw Error("El índice queda fuera de la lista de capas.");
      layers.splice(index, 1);
      layers.splice(change.index, 0, item);
      break;
    case "retouch":
      await retouchLayer(item, change.actions, embeddedIds);
      break;
    case "anchor": {
      const target = findLayer(layers, change.to);
      if (target.id === item.id) throw Error("Elige otra capa como referencia.");
      if (isConnector(item)) throw Error("Usa connect para colocar los extremos del conector.");
      // Las palabras se miden con la fuente del anuncio. Sin cargarla, el anclaje usaría otra caja.
      await ensureDocumentFonts(doc);
      Object.assign(item, anchorLayerPatch(item, target, layers, change));
      break;
    }
    case "connect": {
      if (!isConnector(item)) throw Error("Coloca los extremos en un gráfico con style connector.");
      const { x, y, end, to } = change;
      const target = to === undefined ? undefined : findLayer(layers, to);
      // Los extremos fijos usan proporciones, incluso si la capa de destino está girada o bloqueada.
      if (target && (!isConnectorTarget(target) || [x, y].some((value) => value < 0 || value > 1))) {
        throw Error("Fija el extremo a una capa que no sea fondo ni conector y usa x e y de 0 a 1.");
      }
      Object.assign(item, connectorEndpointPatch(item, end, { x, y }, target));
      break;
    }
  }
}

/** Baja mayúsculas de un color y redondea un entero que el modelo envió como 1080.0. */
function softenValue(value: unknown): unknown {
  if (typeof value === "string" && /^#[0-9a-fA-F]{3}$/.test(value)) {
    const hex = value.slice(1).toLowerCase();
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  if (typeof value === "number" && Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-6) return Math.round(value);
  if (Array.isArray(value)) return value.map(softenValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, softenValue(item)]));
  }
  return value;
}

/** Traduce el rechazo de Zod a una frase con el campo y, cuando aplica, explica cómo ajustar una foto. */
function invalidRecipe(error: unknown): never {
  if (error instanceof ZodError) {
    const detail = error.issues.slice(0, 8).map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "receta";
      return `${path}: ${issue.message}`;
    }).join("; ");
    // Si los ajustes quedaron en una operación incompatible, el modelo necesita saber en qué paso ponerlos.
    const photoKeys = ["crop", "focusX", "focusY", "photoZoom", "contactShadow"];
    const misplacedPhotoFields = error.issues.some((issue) => issue.code === "unrecognized_keys" &&
      issue.path[0] === "changes" && issue.keys.some((key) => photoKeys.includes(key)));
    const kindOnChange = error.issues.some((issue) => issue.code === "unrecognized_keys" &&
      issue.keys.includes("kind"));
    const hint = misplacedPhotoFields
      ? " Usa add o edit y pon focusX, focusY, photoZoom y contactShadow en set. Para retouch usa actions."
      : kindOnChange
        ? " kind solo va en add, junto con name. En edit quítalo: la capa ya existe."
        : "";
    throw Error((detail || "La receta no cumple el formato de Qroma.") + hint);
  }
  throw error;
}

/** Aplica la receta a una copia con las imágenes validadas del archivo de origen, el lienzo actual y el Brand Kit. */
export async function compose(
  input: unknown,
  archive?: AgentArchive,
  localImageIds?: ReadonlySet<string>,
  currentDoc?: TemplateDocument,
) {
  let parsed: z.infer<typeof compositionSchema>;
  try {
    // Primero se acomodan kind y name. Después se bajan colores y se valida el formato real.
    parsed = compositionSchema.parse(softenValue(normalizeRecipe(input)));
  } catch (error) {
    invalidRecipe(error);
  }
  const { name, base, size, changes } = parsed;
  let doc: TemplateDocument;
  const currentAssets = currentDoc ? assetIds(currentDoc) : [];
  if (base.type === "qroma") {
    if (!archive) throw Error("Falta abrir el archivo .qroma de origen.");
    // La plantilla recibe su propia identidad. Las claves internas siguen apuntando a las capas y grupos que se inspeccionaron.
    doc = {
      ...archive.doc, id: uid(), revision: 0, type: "template", source: null,
      createdAt: new Date().toISOString(),
    };
  } else if (base.type === "current") {
    if (!currentDoc) throw Error("No hay un diseño abierto para continuar.");
    // Se clona el documento actual para editarlo sin mutar el estado visible del lienzo.
    doc = {
      ...structuredClone(currentDoc),
      id: uid(),
      revision: 0,
      type: "template",
      source: null,
      createdAt: new Date().toISOString(),
    };
  } else {
    doc = base.type === "blank" ? blank(name, base.width, base.height) : copyTemplate(template(base.id));
  }
  if (size) doc = resizeCanvas(doc, size.width, size.height);
  doc.name = name.trim();
  rememberPalette(doc, parsed.palette);
  // El retoque y la revisión final comprueban las mismas claves para todas las imágenes disponibles.
  const imageIds = new Set<string>([
    ...archive?.embeddedIds ?? [],
    ...localImageIds ?? [],
    ...currentAssets,
    ...brandAssetIdSet(),
  ]);
  for (const [index, change] of changes.entries()) {
    try {
      await applyChange(doc, change, imageIds);
    } catch (error) {
      throw Error(`Cambio ${index + 1} (${change.op}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // Las máscaras se conservan al abrir el paquete o son generadas por el propio retoque.
  for (const item of doc.layers) checkAsset(item.assetId, imageIds);
  try {
    return documentSchema.parse(doc);
  } catch (error) {
    invalidRecipe(error);
  }
}
