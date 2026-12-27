import { documentSchema, layerSchema, type LayerData } from "./model";
import { acceptsShapeShadow } from "./shapeShadow";
import { badgeGradientStyles } from "./gradientFill";
import { italicFontNames, italicLayerKinds } from "./typography";

// Zod envuelve los campos opcionales. El contrato lee el esquema de adentro, el que de verdad limita el valor.
type Readable = {
  type: string;
  options?: readonly string[];
  minValue?: number | null;
  maxValue?: number | null;
  maxLength?: number | null;
  element?: Readable;
  shape?: Record<string, Readable>;
  unwrap?: () => Readable;
};

/**
 * Arma la foto del contrato que el editor acepta hoy (fuentes, estilos, límites y sombra corta).
 * No es una segunda lista: sale del esquema de la capa y de la misma regla del lienzo.
 */
export function documentContract() {
  const layer = layerSchema.shape as unknown as Record<string, Readable>;
  const styles = unique(enumOptions(layer.style, "style"));
  const kinds = enumOptions(layer.kind, "kind");
  return {
    note: "Generado desde el editor. No lo edites a mano: node scripts/qroma-contrato.mjs --escribir",
    fonts: enumOptions(layer.font, "font"),
    italic: { fonts: italicFontNames, kinds: italicLayerKinds },
    kinds,
    styles,
    design: designContract(objectShape(layer.design, "design")),
    badgeGradientStyles,
    photoZoom: bounds(layer.photoZoom, "photoZoom"),
    contactShadow: bounds(layer.contactShadow, "contactShadow"),
    shapeShadow: {
      interval: bounds(layer.shapeShadow, "shapeShadow"),
      // Cada tipo de capa dice qué estilos aceptan la sombra corta. "always" significa todos.
      byKind: shadowByKind(kinds, styles),
    },
    connector: connectorContract(objectShape(layer.connector, "connector")),
    align: enumOptions(layer.align, "align"),
    blend: enumOptions(layer.blend, "blend"),
    fit: enumOptions(layer.fit, "fit"),
    // Lo que la plantilla puede dejar en manos de Producción. El orden es el del selector.
    editable: arrayEnum(layer.editable, "editable"),
    canvas: canvasBounds(),
    text: stringMax(layer.text, "text"),
    fontSize: maximum(layer.fontSize, "fontSize"),
  };
}

/** Quita las claves repetidas y conserva la primera vez que aparecen en el esquema. */
function unique(names: readonly string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    if (seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}

/** Abre un campo opcional para leer la regla que hay debajo. */
function open(schema: Readable) {
  return schema.type === "optional" && schema.unwrap ? schema.unwrap() : schema;
}

/** Lee una lista cerrada del esquema. Falla si el campo dejó de ser una lista. */
function enumOptions(schema: Readable, label: string) {
  const inner = open(schema);
  if (inner.type !== "enum" || !inner.options) {
    throw Error(`El contrato esperaba una lista cerrada en ${label}.`);
  }
  return [...inner.options];
}

/** Lee el tope de caracteres. Falla si el texto dejó de tener máximo. */
function stringMax(schema: Readable, label: string) {
  const inner = open(schema);
  if (inner.type !== "string" || inner.maxLength == null) {
    throw Error(`El contrato esperaba un tope de texto en ${label}.`);
  }
  return inner.maxLength;
}

/** Lee la lista cerrada que hay dentro de un arreglo, como lo que Producción puede editar. */
function arrayEnum(schema: Readable, label: string) {
  const inner = open(schema);
  if (inner.type !== "array" || !inner.element) {
    throw Error(`El contrato esperaba una lista dentro de un arreglo en ${label}.`);
  }
  return enumOptions(inner.element, label);
}

/** Lee solo el máximo. La letra rechaza el cero, pero ese piso no es un intervalo cerrado. */
function maximum(schema: Readable, label: string) {
  const inner = open(schema);
  if (inner.type !== "number" || inner.maxValue == null) {
    throw Error(`El contrato esperaba un máximo en ${label}.`);
  }
  return inner.maxValue;
}

/** El ancho y el alto del anuncio usan el mismo intervalo entero. */
function canvasBounds(): [number, number] {
  const canvas = documentSchema.shape as unknown as Record<string, Readable>;
  const width = bounds(canvas.width, "width");
  const height = bounds(canvas.height, "height");
  if (width[0] !== height[0] || width[1] !== height[1]) {
    throw Error("El ancho y el alto del lienzo no tienen el mismo tope.");
  }
  return width;
}

/** Lee el mínimo y el máximo que el esquema guarda para ese número. */
function bounds(schema: Readable, label: string): [number, number] {
  const inner = open(schema);
  if (inner.type !== "number" || inner.minValue == null || inner.maxValue == null) {
    throw Error(`El contrato esperaba un intervalo numérico en ${label}.`);
  }
  return [inner.minValue, inner.maxValue];
}

/** Abre el objeto anidado de design o de connector. */
function objectShape(schema: Readable, label: string) {
  const inner = open(schema);
  if (inner.type !== "object" || !inner.shape) {
    throw Error(`El contrato esperaba un objeto en ${label}.`);
  }
  return inner.shape;
}

/**
 * Clasifica los ajustes de design tal como el esquema los guarda.
 * Un campo nuevo tiene que decir qué es. Si no, el contrato no se genera y nadie lo copia a medias.
 */
function designContract(shape: Record<string, Readable>) {
  const colors: string[] = [];
  const intervals: Record<string, [number, number]> = {};
  const arrays: Record<string, { value: [number, number] } | { string: { maxLength?: number } } | { object: Record<string, string> }> = {};
  const objects: Record<string, Record<string, string>> = {};
  let density: [number, number] | null = null;
  let arcArrowheads: string[] | null = null;
  let bubbleTailSide: string[] | null = null;
  let photoFilter: string[] | null = null;
  let photoFadeSide: string[] | null = null;
  let verticalAlign: string[] | null = null;
  let shadowStyle: string[] | null = null;
  let badgeBorderDash: string[] | null = null;
  let lineDash: string[] | null = null;
  let qrDotStyle: string[] | null = null;
  let qrLogoShape: string[] | null = null;
  let qrLogoFit: string[] | null = null;
  let chartFormat: string[] | null = null;
  let chartScale: string[] | null = null;
  let chartValueMode: string[] | null = null;
  let chartOrientation: string[] | null = null;
  let pictogramShape: string[] | null = null;
  let timelineOrientation: string[] | null = null;
  let timelineLayout: string[] | null = null;
  let accentBarSide: string[] | null = null;
  let textRingShape: string[] | null = null;
  let tapePattern: string[] | null = null;
  const booleans: string[] = [];
  for (const [key, schema] of Object.entries(shape)) {
    const inner = open(schema);
    if (inner.type === "string") colors.push(key);
    else if (inner.type === "number" && key === "density") density = bounds(schema, "design.density");
    else if (inner.type === "number") intervals[key] = bounds(schema, `design.${key}`);
    else if (inner.type === "enum" && key === "arcArrowheads") arcArrowheads = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "bubbleTailSide") bubbleTailSide = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "photoFilter") photoFilter = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "photoFadeSide") photoFadeSide = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "verticalAlign") verticalAlign = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "shadowStyle") shadowStyle = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "badgeBorderDash") badgeBorderDash = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "lineDash") lineDash = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "qrDotStyle") qrDotStyle = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "qrLogoShape") qrLogoShape = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "qrLogoFit") qrLogoFit = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "chartFormat") chartFormat = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "chartScale") chartScale = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "chartValueMode") chartValueMode = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "chartOrientation") chartOrientation = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "pictogramShape") pictogramShape = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "timelineOrientation") timelineOrientation = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "timelineLayout") timelineLayout = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "accentBarSide") accentBarSide = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "textRingShape") textRingShape = enumOptions(schema, key);
    else if (inner.type === "enum" && key === "tapePattern") tapePattern = enumOptions(schema, key);
    else if (inner.type === "boolean") booleans.push(key);
    else if (inner.type === "array" && inner.element) {
      const elem = open(inner.element);
      if (elem.type === "number") arrays[key] = { value: bounds(inner.element, `design.${key}[]`) };
      else if (elem.type === "string") arrays[key] = { string: elem.maxLength != null ? { maxLength: elem.maxLength } : {} };
      else if (elem.type === "object" && elem.shape) {
        arrays[key] = { object: Object.fromEntries(Object.entries(elem.shape).map(([k, v]) => [k, open(v).type])) };
      } else throw Error(`Elemento de arreglo sin clasificar en design.${key}[] (${elem.type}).`);
    }
    else if (inner.type === "object" && inner.shape) {
      // Registra objetos estructurados opcionales (como `tableData`) con el tipo de cada propiedad.
      objects[key] = Object.fromEntries(Object.entries(inner.shape).map(([k, v]) => [k, open(v).type]));
    }
    else throw Error(`Campo de design sin clasificar: ${key} (${inner.type}).`);
  }
  if (!density || !arcArrowheads || !bubbleTailSide || !photoFilter || !photoFadeSide || !verticalAlign || !shadowStyle || !badgeBorderDash || !lineDash || !qrDotStyle || !qrLogoShape || !qrLogoFit || !chartFormat || !chartScale || !chartValueMode || !chartOrientation || !pictogramShape || !timelineOrientation || !timelineLayout || !accentBarSide || !textRingShape || !tapePattern || !booleans.includes("flip")) {
    throw Error("Al diseño le falta la densidad, el giro, las puntas del arco, la cola del globo, el filtro o desvanecimiento de foto, la alineación vertical, el estilo de sombra, el estilo del borde, el estilo de línea, las opciones de código QR, el formato, la escala, el modo de valor, la orientación, la figura del pictograma, la orientación/disposición de la línea de tiempo, la franja de acento, la forma del sello tipográfico o la trama de cinta.");
  }
  return {
    colors, density, intervals, arrays, objects, arcArrowheads, bubbleTailSide, photoFilter, photoFadeSide, verticalAlign, shadowStyle, badgeBorderDash, lineDash, qrDotStyle, qrLogoShape, qrLogoFit, chartFormat, chartScale, chartValueMode, chartOrientation, pictogramShape, timelineOrientation, timelineLayout, accentBarSide, textRingShape, tapePattern, booleans,
    fields: Object.keys(shape),
  };
}

/** Lee el grosor, los remates, el trazado, la separación y el estilo del conector. Ambos extremos comparten límites. */
function connectorContract(shape: Record<string, Readable>) {
  const caps = enumOptions(shape.startCap, "connector.startCap");
  const endCaps = enumOptions(shape.endCap, "connector.endCap");
  if (caps.join("\0") !== endCaps.join("\0")) {
    throw Error("Los remates del inicio y del final del conector no coinciden.");
  }
  const startGap = bounds(objectShape(shape.start, "connector.start").gap, "connector.start.gap");
  const endGap = bounds(objectShape(shape.end, "connector.end").gap, "connector.end.gap");
  if (startGap[0] !== endGap[0] || startGap[1] !== endGap[1]) {
    throw Error("La separación del inicio y del final del conector no coinciden.");
  }
  return {
    thickness: bounds(shape.thickness, "connector.thickness"),
    caps,
    routes: enumOptions(shape.route, "connector.route"),
    bend: bounds(shape.bend, "connector.bend"),
    curve: bounds(shape.curve, "connector.curve"),
    dashes: enumOptions(shape.dash, "connector.dash"),
    outlineWidth: bounds(shape.outlineWidth, "connector.outlineWidth"),
    cornerRadius: bounds(shape.cornerRadius, "connector.cornerRadius"),
    gap: startGap,
    fields: Object.keys(shape),
  };
}

/**
 * Pregunta a la misma regla del lienzo qué estilos pueden guardar la sombra corta.
 * Si un tipo la acepta en todos los estilos, queda como "always" para no repetir la lista.
 */
function shadowByKind(kinds: readonly string[], styles: readonly string[]) {
  const byKind: Record<string, string[] | "always"> = {};
  for (const kind of kinds) {
    const accepted = styles.filter((style) => acceptsShapeShadow({
      kind: kind as LayerData["kind"],
      style: style as LayerData["style"],
    }));
    byKind[kind] = accepted.length === styles.length ? "always" : accepted;
  }
  return byKind;
}
