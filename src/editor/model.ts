import { z } from "zod";
import { diagonalBandStyles } from "./diagonals";
import { backgroundDesigns, badgeDesigns, brandDesigns, hasBrandArtwork, photoFrames, techDesigns, textDesigns } from "./designs";
import { graphicStyles } from "./graphics";
import { acceptsWordStyles, textWords, wordUnderlineStyles } from "./wordStyles";
import { validateContainerPadding } from "./badgeLayout";
import { validateCardAccentBar } from "./cardAccentBar";
import { validateCornerRadius } from "./cornerRadius";
import { connectorSchema, isConnector, isConnectorTarget, remapConnector, scaledConnector } from "./connectors";
import { acceptsShapeShadow, shapeShadowLimits } from "./shapeShadow";
import { acceptsItalic } from "./typography";
import { acceptsBadgeGradient } from "./gradientFill";
import { validateBadgeBorder } from "./borderGradient";
import { acceptsReflectionSettings } from "./photoReflection";
import { acceptsLayerBlend, blendModes } from "./layerBlend";
import { layerDesignSchema } from "./layerDesignSchema";
import { scaledLayerDesign } from "./layerResize";
import { validatePhotoStyle } from "./photoStyle";
import { validateBackdropBlur } from "./backdropBlur";
import { validateChartDesign } from "./chartGeometry";
import { validatePhotoFade } from "./photoFade";
import { validatePhotoFramePaper } from "./photoFramePaper";
import { validatePhotoShadow } from "./photoShadow";
import { validatePhotoVignette } from "./photoVignette";
import { validateShapeBlur } from "./shapeBlur";
import { acceptsBubbleTail } from "./bubbleGeometry";
import { validateTextDesign } from "./textDecorative";
import { acceptsTextGradient } from "./textGradient";
import { remapClipTarget, validateLayerClip } from "./layerClip";
import { validateLayerFlip } from "./layerFlip";
import { validateRuleLine } from "./ruleLineGeometry";
import { validateQrDesign } from "./qrCodeGeometry";
import { validateTableDesign } from "./tableGeometry";
import { validateTimelineDesign } from "./timelineGeometry";
import { validateHandDrawnDesign } from "./handDrawnBorder";
import { groupMotionSchema, validateGroupMotions } from "./groupMotion";
import { layerMotionSchema, validateLayerMotion } from "./layerMotion";
import { documentMotionSchema } from "./documentMotion";
import { documentSeriesSchema } from "./documentSeries";
import { speakerNotesSchema } from "./speakerNotes";

// Zod 4 ya rechaza Infinity y NaN en z.number(). .finite() quedó obsoleto.
const number = z.number();
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const size = number.int().min(1).max(8192);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
// El encuadre se guarda como factor. El inspector muestra los mismos límites en porcentaje.
export const photoZoomLimits = { min: 1, max: 8 } as const;
// La sombra de apoyo se guarda como fuerza, igual que la opacidad. 0 la apaga y 1 es la más oscura que dibuja Qroma.
export const contactShadowLimits = { min: 0, max: 1 } as const;
// El acuerdo visual reúne de 2 a 8 colores (principales más neutros o pasteles de apoyo) y hasta tres fuentes.
export const paletteColorLimits = { min: 2, max: 8 } as const;
export const paletteFontLimits = { min: 1, max: 4 } as const;
// Los campos de edición usan el mismo máximo de caracteres que el documento v1.
export const layerTextLimit = 10000;
export const kinds = ["background", "photo", "text", "badge", "logo", "graphic"] as const;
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
  "Anton",
  "Bangers",
  "Caveat",
] as const;

// Los estilos registran posiciones de palabra sobre un texto de referencia. El contenido sigue siendo un solo campo.
export const wordStyleSchema = z.strictObject({
  index: z.number().int().min(0).max(layerTextLimit - 1).describe("Índice de la palabra desde cero, contando palabras separadas por espacios."),
  ink: hex.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional().describe("true activa cursiva; false deja la palabra recta."),
  fontSize: number.positive().max(8192).optional(),
  highlight: hex.optional().describe("Color hexadecimal de la pastilla de resaltado detrás de esta palabra."),
  shadowColor: z.string().regex(/^(#[0-9a-f]{6}|none)$/).optional().describe("Color hex de la sombra de esta palabra, o \"none\" para apagar la sombra de la capa solo en esta palabra."),
  underline: z.enum(wordUnderlineStyles).optional().describe("Estilo de subrayado de esta palabra: solid (línea recta), wavy (ondulado) o marker (trazo de marcador detrás)."),
  underlineColor: hex.optional().describe("Color hex opcional del subrayado o marcador de esta palabra (si se omite, solid/wavy heredan la tinta y marker usa #facc15 en tintas oscuras/saturadas)."),
  strike: z.boolean().optional().describe("true tacha esta palabra con una línea horizontal central."),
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
        (word.ink === undefined && word.bold === undefined && word.italic === undefined &&
         word.fontSize === undefined && word.highlight === undefined && word.shadowColor === undefined &&
         word.underline === undefined && word.underlineColor === undefined && word.strike === undefined)) {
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
    .describe("Fuerza de la sombra corta de una foto, un distintivo o una forma, de 0 a 1. 0 la apaga y 0.4 deja una sombra baja y suave.")
    .optional(),
  connector: connectorSchema.optional(),
  clipTo: id.nullable().optional().describe("Clave de una capa marco (texto, rectángulo, círculo, globo o forma rellena) que recorta esta capa a su interior."),
  editable: z.array(z.enum(["text", "asset", "crop"])),
  style: z.enum([
    ...graphicStyles, ...diagonalBandStyles,
    ...backgroundDesigns.map(({ id }) => id), ...brandDesigns.map(({ id }) => id),
    ...badgeDesigns.map(({ id }) => id), ...techDesigns.map(({ id }) => id),
    ...photoFrames.map(({ id }) => id), ...textDesigns.map(({ id }) => id),
  ]),
  // Los ajustes son opcionales para abrir documentos v1 que ya tenían estos estilos.
  design: layerDesignSchema.optional(),
  motion: layerMotionSchema.optional(),
});
// Los grupos apuntan a la pila de capas y su nombre los distingue dentro de la plantilla.
export const groupNameSchema = z.string().min(1).max(160).refine((name) => name === name.trim());
export const paletteSchema = z.strictObject({
  colors: z.array(hex).min(paletteColorLimits.min).max(paletteColorLimits.max)
    .describe("Colores hex del acuerdo, de 2 a 8. color, ink, contorno y sombra deben salir de aquí."),
  fonts: z.array(z.enum(fontNames)).min(paletteFontLimits.min).max(paletteFontLimits.max)
    .describe("Una a tres fuentes del catálogo. El texto del diseño no usa otra."),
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

const layerGroupSchema = z.strictObject({ id, name: groupNameSchema, layerIds: z.array(id).min(2).max(200), motion: groupMotionSchema.optional() });

/** Valida el documento v1, incluida la marca de generación de las plantillas que la tienen. */
export const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    id,
    revision: number.int().nonnegative(),
    name: z.string().max(160).refine((name) => name.trim().length > 0),
    width: size,
    height: size,
    type: z.enum(["template", "piece"]),
    // La revisión de origen es la de una plantilla ya guardada. El primer guardado pasa de 0 a 1.
    source: z.object({ id, revision: number.int().min(1) }).nullable(),
    // Las plantillas previas pueden omitir esta marca. La biblioteca la muestra cuando conoce su origen.
    origin: z.literal("ai").optional(),
    // Instante de creación en UTC. Los documentos anteriores no lo traen y la biblioteca los trata como más antiguos.
    createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/).optional(),
    palette: paletteSchema.optional(),
    series: documentSeriesSchema.optional(),
    notes: speakerNotesSchema.optional(),
    motion: documentMotionSchema.optional(),
    layers: z.array(layerSchema).max(200),
    groups: z.array(layerGroupSchema).max(100).optional(),
  })
  .superRefine((doc, ctx) => {
    const layers = new Map(doc.layers.map((l) => [l.id, l]));
    if (layers.size !== doc.layers.length) {
      ctx.addIssue({ code: "custom", message: "Identificadores de capa repetidos" });
    }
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
        const endpoint = item.connector?.[end];
        if (endpoint?.auto && !endpoint.layerId) {
          ctx.addIssue({ code: "custom", path: ["layers", index, "connector", end, "auto"],
            message: "El borde automático solo se usa cuando el extremo sigue a una capa" });
        }
        if ((endpoint?.gap ?? 0) > 0 && !endpoint?.layerId) {
          ctx.addIssue({ code: "custom", path: ["layers", index, "connector", end, "gap"],
            message: "La separación del conector solo se usa cuando el extremo sigue a una capa" });
        }
        const targetId = endpoint?.layerId;
        if (!targetId) continue;
        const target = layers.get(targetId);
        if (!target || !isConnectorTarget(target)) {
          ctx.addIssue({ code: "custom", path: ["layers", index, "connector", end],
            message: "Fija el extremo a una capa existente distinta de un fondo o conector" });
        }
      }
      if (item.wordStyles && !acceptsWordStyles(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "wordStyles"], message: "Usa estilos por palabra en una capa de texto o en un distintivo sin imagen" });
      }
      // La cursiva solo se acepta cuando la capa puede dibujar una variante auténtica.
      if ((item.italic || item.wordStyles?.words.some((word) => word.italic)) && !acceptsItalic(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "italic"],
          message: `La capa «${item.name}» no puede usar cursiva con la fuente «${item.font}». Usa una capa de texto o un distintivo con una fuente compatible` });
      }
      // El degradado respeta la caja y el contorno de los distintivos, formas rellenas y textos que lo pueden pintar.
      if (item.design?.gradientFill && !acceptsBadgeGradient(item) && !acceptsTextGradient(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "design", "gradientFill"],
          message: "Usa el degradado de relleno en una cápsula, placa rectangular, forma vectorial rellena o capa de texto sin imagen" });
      }
      // El borde exterior (sólido o degradado) se aplica a fotos, distintivos rellenos, rectángulos, globos y formas rellenas.
      validateBadgeBorder(item, index, ctx);
      validatePhotoStyle(item, index, ctx);
      // La dirección y posición de la cola solo aplican a globos de diálogo, pensamiento o grito.
      const bubbleField = item.design?.bubbleTailSide !== undefined ? "bubbleTailSide"
        : item.design?.bubbleTailOffset !== undefined ? "bubbleTailOffset" : null;
      if (bubbleField && !acceptsBubbleTail(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "design", bubbleField],
          message: "Usa la cola de globo solo en speechBubble, thoughtBubble o shoutBubble" });
      }
      validateTextDesign(item, index, ctx);
      // Los logos y adornos con imagen conservan los controles de encuadre propios de su tipo.
      if (item.photoZoom !== undefined && item.kind !== "photo") {
        ctx.addIssue({ code: "custom", path: ["layers", index, "photoZoom"], message: "Usa el zoom en una capa de foto" });
      }
      // La sombra sigue a los pies de una foto. En un texto o un logo no tiene piso que calcular.
      if (item.contactShadow !== undefined && item.kind !== "photo") {
        ctx.addIssue({ code: "custom", path: ["layers", index, "contactShadow"], message: "Usa la sombra de apoyo en una capa de foto" });
      }
      // La sombra corta levanta una foto, una placa o una forma. En otro tipo no hay silueta a la que seguir.
      if (item.shapeShadow !== undefined && !acceptsShapeShadow(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "shapeShadow"], message: "Usa la sombra corta en una foto, un distintivo o una forma" });
      }
      // El fondo no tiene nada debajo. Mezclarlo abre un hueco transparente en el PNG.
      if (item.blend !== undefined && !acceptsLayerBlend(item)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "blend"], message: "Usa la mezcla en una capa que no sea el fondo" });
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
      validateLayerClip(item, index, layers, ctx);
      validateLayerFlip(item, index, ctx);
      validateContainerPadding(item, index, ctx);
      validateCardAccentBar(item, index, ctx);
      validateCornerRadius(item, index, ctx);
      validateRuleLine(item, index, ctx);
      validatePhotoFade(item, index, ctx);
      validatePhotoFramePaper(item, index, ctx);
      validatePhotoVignette(item, index, ctx);
      validatePhotoShadow(item, index, ctx);
      validateShapeBlur(item, index, ctx);
      validateBackdropBlur(item, index, ctx);
      validateChartDesign(item, index, ctx);
      validateTimelineDesign(item, index, ctx);
      validateTableDesign(item, index, ctx, fontNames);
      validateHandDrawnDesign(item, index, ctx);
      validateQrDesign(item, index, ctx);
      validateLayerMotion(item, index, ctx);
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
    validateGroupMotions(doc, ctx);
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
    // Los distintivos (cápsulas, placas y etiquetas) nacen centrados tanto en pantalla como en recetas.
    align: kind === "badge" ? "center" : "left",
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
/** Crea una plantilla en revisión cero con un fondo editable del tamaño solicitado en píxeles y color opcional. */
export function blank(name: string, width: number, height: number, color = "#ffffff"): TemplateDocument {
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
        color,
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
  delete copy.series;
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
    layers: copy.layers.map((layer) => ({ ...remapClipTarget(remapConnector(layer, ids), ids), id: ids.get(layer.id)! })),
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
/** Reúne una sola vez cada imagen, máscara y logo central de código QR usados en el documento. */
export const assetIds = (doc: TemplateDocument) => [...new Set(doc.layers.flatMap((l) => [l.assetId, l.maskId, l.design?.qrLogoAssetId]).filter((v): v is string => !!v))];
