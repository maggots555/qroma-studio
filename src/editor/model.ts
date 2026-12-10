import { z } from "zod";
import { diagonalBandStyles } from "./diagonals";
import { backgroundDesigns, badgeDesigns, brandDesigns, designLimits, hasBrandArtwork, photoFrames, techDesigns } from "./designs";
import { graphicStyles } from "./graphics";
import { arcArrowheads, arcLimits } from "./arcGeometry";
import { textWords } from "./wordStyles";
import { connectorSchema, isConnector, isConnectorTarget, remapConnector, scaledConnector } from "./connectors";
import { acceptsShapeShadow, shapeShadowLimits } from "./shapeShadow";
import { acceptsItalic } from "./typography";
import { acceptsBadgeGradient } from "./gradientFill";
import { acceptsBadgeBorder, badgeBorderLimits } from "./badgeBorder";
import { acceptsReflectionSettings, reflectionHeightLimits, reflectionOpacityLimits } from "./photoReflection";
import { acceptsLayerBlend, blendModes } from "./layerBlend";
import { scaledLayerDesign } from "./layerResize";

// Zod 4 ya rechaza Infinity y NaN en z.number(). .finite() quedó obsoleto.
const number = z.number();
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const size = number.int().min(1).max(8192);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
// El encuadre se guarda como factor. El inspector muestra los mismos límites en porcentaje.
export const photoZoomLimits = { min: 1, max: 8 } as const;
// La sombra de apoyo se guarda como fuerza, igual que la opacidad. 0 la apaga y 1 es la más oscura que dibuja Qroma.
export const contactShadowLimits = { min: 0, max: 1 } as const;
// El acuerdo visual cabe en una frase: pocos colores y como máximo dos fuentes.
export const paletteColorLimits = { min: 2, max: 5 } as const;
export const paletteFontLimits = { min: 1, max: 2 } as const;
// Los campos de edición usan el mismo máximo de caracteres que el documento v1.
export const layerTextLimit = 10000;
export const kinds = [
  "background",
  "photo",
  "text",
  "badge",
  "logo",
  "graphic",
] as const;
export type Kind = (typeof kinds)[number];

// Estos nombres se guardan en el JSON v1. El selector y Zod comparten exactamente la misma lista.
export const fontNames = [
  "Arial",
  "Inter Variable",
  "Georgia",
  "Courier New",
  "Barlow Condensed",
  "Montserrat",
  "Lora",
  "Oxanium",
  "Atkinson Hyperlegible Next",
  "Bricolage Grotesque",
  "Fraunces",
  "IBM Plex Mono",
] as const;

// Los estilos registran posiciones de palabra sobre un texto de referencia. El contenido sigue siendo un solo campo.
export const wordStyleSchema = z.strictObject({
  index: z.number().int().min(0).max(layerTextLimit - 1).describe("Índice de la palabra desde cero, contando palabras separadas por espacios."),
  ink: hex.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional().describe("true activa cursiva; false deja la palabra recta."),
  fontSize: number.positive().max(8192).optional(),
});
/** Comprueba cada formato contra la posición de su palabra en el texto de referencia. */
const wordStylesSchema = z.strictObject({
  text: z.string().max(layerTextLimit),
  words: z.array(wordStyleSchema).max(layerTextLimit),
}).superRefine(({ text, words }, ctx) => {
  const count = textWords(text).length;
  let last = -1;
  for (const [position, word] of words.entries()) {
    // Un estilo tiene que referirse a una palabra existente y aportar al menos un ajuste propio.
    if (word.index <= last || word.index >= count ||
        (word.ink === undefined && word.bold === undefined && word.italic === undefined && word.fontSize === undefined)) {
      ctx.addIssue({ code: "custom", path: ["words", position], message: "Estilo por palabra repetido, vacío o fuera del texto" });
    }
    last = word.index;
  }
});

/** Define los campos compartidos por las capas y los valores que puede leer el editor. */
export const layerSchema = z.object({
  id,
  name: z.string().max(160),
  kind: z.enum(kinds),
  x: number,
  y: number,
  width: number.positive(),
  height: number.positive(),
  rotation: number,
  visible: z.boolean(),
  locked: z.boolean(),
  opacity: number.min(0).max(1),
  blend: z.enum(blendModes)
    .describe("Mezcla de la capa con lo ya dibujado: multiply, screen u overlay. Si se omite, pinta encima.")
    .optional(),
  color: hex,
  ink: hex,
  text: z.string().max(layerTextLimit),
  wordStyles: wordStylesSchema.optional(),
  fontSize: number.positive().max(8192),
  font: z.enum(fontNames),
  bold: z.boolean(),
  italic: z.boolean().optional().describe("Cursiva auténtica en capas de texto y distintivos con una fuente compatible."),
  align: z.enum(["left", "center", "right"]),
  assetId: id.nullable(),
  maskId: id.nullable(),
  fit: z.enum(["contain", "cover"]),
  photoZoom: number.min(photoZoomLimits.min).max(photoZoomLimits.max)
    .describe("Factor de zoom para capas photo sobre su encuadre fit. 1 conserva el tamaño base y 8 lo multiplica por ocho.").optional(),
  focusX: number.min(0).max(1),
  focusY: number.min(0).max(1),
  enhanced: z.boolean(),
  reflection: z.boolean(),
  contactShadow: number.min(contactShadowLimits.min).max(contactShadowLimits.max)
    .describe("Fuerza de la sombra de apoyo bajo una foto, de 0 a 1. 0 la apaga y 0.4 deja una sombra corta y suave.")
    .optional(),
  shapeShadow: number.min(shapeShadowLimits.min).max(shapeShadowLimits.max)
    .describe("Fuerza de la sombra corta de un distintivo o una forma, de 0 a 1. 0 la apaga y 0.4 deja una sombra baja y suave.")
    .optional(),
  connector: connectorSchema.optional(),
  editable: z.array(z.enum(["text", "asset", "crop"])),
  style: z.enum([
    ...graphicStyles, ...diagonalBandStyles,
    ...backgroundDesigns.map(({ id }) => id), ...brandDesigns.map(({ id }) => id),
    ...badgeDesigns.map(({ id }) => id), ...techDesigns.map(({ id }) => id),
    ...photoFrames.map(({ id }) => id),
  ]),
  // Los ajustes son opcionales para abrir documentos v1 que ya tenían estos estilos.
  design: z.strictObject({
    endColor: hex.optional(),
    gradientFill: z.boolean().optional().describe("Activa el degradado lineal de dos colores en una cápsula o placa rectangular."),
    badgeBorderWidth: number.min(badgeBorderLimits.min).max(badgeBorderLimits.max)
      .describe("Grosor del borde exterior de un distintivo relleno en píxeles del anuncio. 0 lo apaga.").optional(),
    badgeBorderColor: hex.describe("Color hexadecimal del borde exterior de un distintivo relleno.").optional(),
    middleColor: hex.optional(),
    symbolColor: hex.optional(),
    textOutlineColor: hex.optional(),
    angle: number.min(designLimits.angle.min).max(designLimits.angle.max).optional(),
    density: number.int().min(designLimits.density.min).max(designLimits.density.max).optional(),
    stroke: number.min(designLimits.stroke.min).max(designLimits.stroke.max).optional(),
    balance: number.min(designLimits.balance.min).max(designLimits.balance.max).optional(),
    tracking: number.min(designLimits.tracking.min).max(designLimits.tracking.max).optional(),
    leading: number.min(designLimits.leading.min).max(designLimits.leading.max).optional(),
    // El contorno se guarda en píxeles del anuncio (0 a 64) y la opacidad de sombra como proporción entre 0 y 1.
    textOutlineWidth: number.min(designLimits.textOutlineWidth.min).max(designLimits.textOutlineWidth.max).optional(),
    textShadowOpacity: number.min(designLimits.textShadowOpacity.min).max(designLimits.textShadowOpacity.max).optional(),
    textShadowColor: hex.describe("Color hexadecimal de la sombra del texto. Si se omite, la sombra queda negra.").optional(),
    shapeShadowColor: hex.describe("Color hexadecimal de la sombra corta de un distintivo o una forma. Si se omite, la sombra queda negra.").optional(),
    frameCut: number.min(designLimits.frameCut.min).max(designLimits.frameCut.max).optional(),
    // El reflejo conserva el interruptor booleano en la capa y guarda aquí su opacidad y altura proporcionales.
    reflectionOpacity: number.min(reflectionOpacityLimits.min).max(reflectionOpacityLimits.max)
      .describe("Opacidad inicial del reflejo de una foto, de 0.05 a 0.8 (defecto 0.22).").optional(),
    reflectionHeight: number.min(reflectionHeightLimits.min).max(reflectionHeightLimits.max)
      .describe("Fracción del alto de caja reservada al reflejo de una foto, de 0.1 a 0.5 (defecto 0.22).").optional(),
    // El arco se guarda en grados horarios desde arriba y el grosor como porcentaje del radio.
    arcStart: number.min(arcLimits.arcStart.min).max(arcLimits.arcStart.max).describe("Inicio en grados. 0 apunta hacia arriba.").optional(),
    arcSweep: number.min(arcLimits.arcSweep.min).max(arcLimits.arcSweep.max).describe("Apertura en grados en sentido horario. 360 cierra el arco.").optional(),
    arcThickness: number.min(arcLimits.arcThickness.min).max(arcLimits.arcThickness.max).describe("Grosor del arco o anillo como porcentaje del radio.").optional(),
    arcArrowheads: z.enum(arcArrowheads).describe("Puntas al inicio, al final o en ambos extremos de un arco abierto.").optional(),
    flip: z.boolean().optional(),
  }).optional(),
});
// Los grupos apuntan a la pila de capas y su nombre los distingue dentro de la plantilla.
export const groupNameSchema = z.string().min(1).max(160).refine((name) => name === name.trim());
export const paletteSchema = z.strictObject({
  colors: z.array(hex).min(paletteColorLimits.min).max(paletteColorLimits.max)
    .describe("Colores hex del acuerdo, de 2 a 5. color, ink, contorno y sombra deben salir de aquí."),
  fonts: z.array(z.enum(fontNames)).min(paletteFontLimits.min).max(paletteFontLimits.max)
    .describe("Una o dos fuentes del catálogo. El texto del diseño no usa otra."),
}).superRefine((palette, ctx) => {
  const colors = palette.colors.map((color) => color.toLowerCase());
  if (new Set(colors).size !== colors.length) {
    ctx.addIssue({ code: "custom", path: ["colors"], message: "El acuerdo repite un color" });
  }
  if (new Set(palette.fonts).size !== palette.fonts.length) {
    ctx.addIssue({ code: "custom", path: ["fonts"], message: "El acuerdo repite una fuente" });
  }
});
export type PaletteAgreement = z.infer<typeof paletteSchema>;

const layerGroupSchema = z.strictObject({
  id,
  name: groupNameSchema,
  layerIds: z.array(id).min(2).max(200),
});

/** Valida el documento v1, incluida la marca de generación de las plantillas que la tienen. */
export const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    id,
    revision: number.int().nonnegative(),
    name: z
      .string()
      .max(160)
      .refine((name) => name.trim().length > 0),
    width: size,
    height: size,
    type: z.enum(["template", "piece"]),
    // La revisión de origen es la de una plantilla ya guardada. El primer guardado pasa de 0 a 1.
    source: z.object({ id, revision: number.int().min(1) }).nullable(),
    // Las plantillas previas pueden omitir esta marca. La biblioteca la muestra cuando conoce su origen.
    origin: z.literal("ai").optional(),
    // Instante de creación en UTC. Los documentos anteriores no lo traen y la biblioteca los trata como más antiguos.
    createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/).optional(),
    // Los documentos anteriores no lo traen. Si falta, no hay acuerdo que vigilar.
    palette: paletteSchema.optional(),
    layers: z.array(layerSchema).max(200),
    groups: z.array(layerGroupSchema).max(100).optional(),
  })
  .superRefine((doc, ctx) => {
    const layers = new Map(doc.layers.map((l) => [l.id, l]));
    if (layers.size !== doc.layers.length)
      ctx.addIssue({
        code: "custom",
        message: "Identificadores de capa repetidos",
      });
    if ((doc.type === "piece") !== Boolean(doc.source))
      ctx.addIssue({ code: "custom", message: "Origen de pieza inválido" });
    // Las piezas identifican su plantilla mediante source, que ya conserva la marca en su revisión.
    if (doc.type === "piece" && doc.origin) {
      ctx.addIssue({ code: "custom", path: ["origin"], message: "La marca de IA corresponde a la plantilla" });
    }
    // Las capas de texto son las que pueden distribuir los estilos dentro del contenido.
    for (const [index, item] of doc.layers.entries()) {
      // Los conectores son formas dibujadas. Solo pueden seguir capas existentes que tengan una caja independiente.
      if ((item.style === "connector" || item.connector) && (!isConnector(item) || item.assetId || item.maskId)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "connector"], message: "Usa el conector en un gráfico sin imagen" });
      }
      for (const end of ["start", "end"] as const) {
        const targetId = item.connector?.[end]?.layerId;
        if (!targetId) continue;
        const target = layers.get(targetId);
        if (!target || !isConnectorTarget(target)) {
          ctx.addIssue({ code: "custom", path: ["layers", index, "connector", end],
            message: "Fija el extremo a una capa existente distinta de un fondo o conector" });
        }
      }
      if (item.wordStyles && (item.kind !== "text" || item.assetId)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "wordStyles"], message: "Usa estilos por palabra en una capa de texto" });
      }
      // La cursiva solo se acepta cuando la capa puede dibujar una variante auténtica.
      if ((item.italic || item.wordStyles?.words.some((word) => word.italic)) && !acceptsItalic(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "italic"],
          message: `La capa «${item.name}» no puede usar cursiva con la fuente «${item.font}». Usa una capa de texto o un distintivo con una fuente compatible` });
      }
      // El degradado respeta la caja y el contorno de las dos formas que lo pueden pintar.
      if (item.design?.gradientFill && !acceptsBadgeGradient(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "design", "gradientFill"],
          message: "Usa el degradado de relleno en una cápsula o placa rectangular sin imagen" });
      }
      // El borde exterior se aplica solo a distintivos con placa rellena.
      if ((item.design?.badgeBorderWidth ?? 0) > 0 && !acceptsBadgeBorder(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "design", "badgeBorderWidth"],
          message: "Usa el borde del distintivo en una placa rellena sin imagen" });
      }
      // Los logos y adornos con imagen conservan los controles de encuadre propios de su tipo.
      if (item.photoZoom !== undefined && item.kind !== "photo") {
        ctx.addIssue({ code: "custom", path: ["layers", index, "photoZoom"], message: "Usa el zoom en una capa de foto" });
      }
      // La sombra sigue a los pies de una foto. En un texto o un logo no tiene piso que calcular.
      if (item.contactShadow !== undefined && item.kind !== "photo") {
        ctx.addIssue({
          code: "custom",
          path: ["layers", index, "contactShadow"],
          message: "Usa la sombra de apoyo en una capa de foto",
        });
      }
      // La sombra corta levanta una placa o una forma. En otro tipo no hay silueta a la que seguir.
      if (item.shapeShadow !== undefined && !acceptsShapeShadow(item)) {
        ctx.addIssue({
          code: "custom",
          path: ["layers", index, "shapeShadow"],
          message: "Usa la sombra corta en un distintivo o una forma",
        });
      }
      // El fondo no tiene nada debajo. Mezclarlo abre un hueco transparente en el PNG.
      if (item.blend !== undefined && !acceptsLayerBlend(item)) {
        ctx.addIssue({
          code: "custom",
          path: ["layers", index, "blend"],
          message: "Usa la mezcla en una capa que no sea el fondo",
        });
      }
      // Los ajustes de reflejo solo tienen efecto en capas de imagen.
      if (
        (item.design?.reflectionOpacity !== undefined || item.design?.reflectionHeight !== undefined)
        && !acceptsReflectionSettings(item)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["layers", index, "design", item.design?.reflectionOpacity !== undefined ? "reflectionOpacity" : "reflectionHeight"],
          message: "Usa los ajustes de reflejo en una capa de foto o logo con imagen",
        });
      }
    }
    // Una capa pertenece a un solo grupo. Las claves y los nombres distinguen los grupos.
    const grouped = new Set<string>();
    const groupIds = new Set<string>();
    const names = new Set<string>();
    for (const [index, group] of (doc.groups ?? []).entries()) {
      if (groupIds.has(group.id) || names.has(group.name)) {
        ctx.addIssue({ code: "custom", path: ["groups", index], message: "Identificador o nombre de grupo repetido" });
      }
      groupIds.add(group.id);
      names.add(group.name);
      for (const member of group.layerIds) {
        if (!layers.has(member) || grouped.has(member)) {
          ctx.addIssue({ code: "custom", path: ["groups", index, "layerIds"], message: "Capa inexistente o repetida en grupos" });
        }
        grouped.add(member);
      }
    }
  });

export type LayerData = z.infer<typeof layerSchema>;
export type LayerGroup = z.infer<typeof layerGroupSchema>;
export type TemplateDocument = z.infer<typeof documentSchema>;

/** Indica si Diseño autorizó a Producción a encuadrar, transformar y retocar esta foto. */
export function canAdjustPiecePhoto(layer: LayerData) {
  // Las piezas ya guardadas conservan el permiso «crop» de la plantilla que les dio origen.
  return layer.kind === "photo" && layer.editable.includes("crop");
}

/** Determina si el editor puede mover o redimensionar la capa en el lienzo. */
export function canTransformLayer(layer: LayerData, type: TemplateDocument["type"]) {
  // En una pieza manda el permiso heredado. El candado de la maestra sirve para editar la plantilla.
  return type === "piece" ? canAdjustPiecePhoto(layer) : !layer.locked;
}

/** Indica si el texto dibujado de una capa puede editarse directamente desde el lienzo. */
export function canEditCanvasText(layer: LayerData, type: TemplateDocument["type"]) {
  // Una imagen guardada tiene prioridad sobre el texto. En Producción manda el permiso de la plantilla.
  const text = !layer.assetId && (layer.kind === "text" || layer.kind === "badge" || hasBrandArtwork(layer));
  return layer.visible && text && (type === "piece" ? layer.editable.includes("text") : !layer.locked);
}

/** Genera una clave nueva para distinguir documentos, capas e imágenes. */
export const uid = () => crypto.randomUUID();
export const kindNames: Record<Kind, string> = {
  background: "Fondo",
  photo: "Foto",
  text: "Texto",
  badge: "Distintivo",
  logo: "Logo",
  graphic: "Gráfico",
};
/** Construye una capa completa con valores iniciales y aplica las propiedades específicas de su tipo. */
export function layer(
  kind: Kind,
  name: string,
  props: Partial<LayerData> = {},
): LayerData {
  return {
    id: uid(),
    kind,
    name,
    x: 0,
    y: 0,
    width: 250,
    height: 80,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#292733",
    ink: "#ffffff",
    text: "",
    fontSize: 40,
    font: "Arial",
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    enhanced: false,
    reflection: false,
    editable: [],
    style: "plain",
    ...props,
  };
}
/** Crea una plantilla en revisión cero con un fondo blanco editable del tamaño solicitado en píxeles. */
export function blank(
  name: string,
  width: number,
  height: number,
): TemplateDocument {
  return {
    schemaVersion: 1,
    id: uid(),
    revision: 0,
    name,
    width,
    height,
    type: "template",
    source: null,
    createdAt: new Date().toISOString(),
    // El fondo en blanco hereda el estado desbloqueado de una capa nueva para editarlo desde el primer encargo.
    layers: [
      layer("background", "Fondo", {
        width,
        height,
        color: "#ffffff",
      }),
    ],
  };
}

/** Cambia el tamaño en píxeles, conserva la identidad y encuadra las capas con una escala uniforme. */
export function resizeCanvas(doc: TemplateDocument, width: number, height: number): TemplateDocument {
  if (width === doc.width && height === doc.height) return doc;
  // Usa la escala que cabe en ambos ejes y centra el diseño en el espacio restante.
  const scale = Math.min(width / doc.width, height / doc.height);
  const offsetX = (width - doc.width * scale) / 2;
  const offsetY = (height - doc.height * scale) / 2;
  const layers = doc.layers.map((item) => {
    // Un fondo que ya cubría el lienzo conserva esa función en el nuevo formato.
    if (item.kind === "background" && !item.x && !item.y && !item.rotation && item.width === doc.width && item.height === doc.height) {
      return { ...item, width, height };
    }
    const design = scaledLayerDesign(item.design, scale);
    return {
      ...item,
      x: offsetX + item.x * scale,
      y: offsetY + item.y * scale,
      width: Math.max(0.000001, item.width * scale),
      height: Math.max(0.000001, item.height * scale),
      fontSize: Math.min(8192, Math.max(0.000001, item.fontSize * scale)),
      ...(design !== item.design && { design }),
      ...(isConnector(item) && { connector: scaledConnector(item, scale) }),
      ...(item.wordStyles && { wordStyles: { ...item.wordStyles, words: item.wordStyles.words.map((word) => ({
        ...word,
        ...(word.fontSize && { fontSize: Math.min(8192, Math.max(0.000001, word.fontSize * scale)) }),
      })) } }),
    };
  });
  return { ...doc, width, height, layers };
}
/** Crea una plantilla independiente con la misma composición y los mismos recursos de imagen. */
export function copyTemplate(doc: TemplateDocument): TemplateDocument {
  const copy = structuredClone(doc);
  const suffix = " · copia";
  // Reserva espacio para el sufijo dentro del límite del editor y conserva completos los caracteres Unicode.
  const name = copy.name.slice(0, 150 - suffix.length).replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
  // Un mapa conserva las referencias de grupos y conectores al asignar nuevas claves a las capas.
  const ids = new Map(copy.layers.map((item) => [item.id, uid()]));
  return {
    ...copy,
    id: uid(),
    revision: 0,
    name: name + suffix,
    type: "template",
    source: null,
    createdAt: new Date().toISOString(),
    layers: copy.layers.map((layer) => ({ ...remapConnector(layer, ids), id: ids.get(layer.id)! })),
    ...(copy.groups && {
      groups: copy.groups.map((group) => ({
        ...group, id: uid(), layerIds: group.layerIds.map((member) => ids.get(member)!),
      })),
    }),
  };
}
/**
 * Copia las capas de la plantilla y asigna a la pieza su propia identidad e historial de guardado.
 * La pieza refiere a la revisión de su plantilla, donde se conserva la marca de generación.
 */
export function copyPiece(doc: TemplateDocument): TemplateDocument {
  const copy = structuredClone(doc);
  delete copy.origin;
  return {
    ...copy,
    id: uid(),
    revision: 0,
    name: doc.name.slice(0, 152) + " · Pieza",
    type: "piece",
    source: { id: doc.id, revision: doc.revision },
    createdAt: new Date().toISOString(),
  };
}
/** Reúne una sola vez cada imagen y máscara usada en el documento. */
export const assetIds = (doc: TemplateDocument) => [
  ...new Set(
    doc.layers
      .flatMap((l) => [l.assetId, l.maskId])
      .filter((v): v is string => !!v),
  ),
];
