import { compactDesignSubSchemas } from "./designSubSchemas";
import { graphicStylePaint } from "./designs";
import { paletteColorLimits, paletteFontLimits } from "./model";

/**
 * Compactadores puros para las secciones más pesadas del catálogo (`fotos`, `formas` y `esquema`).
 *
 * Reducen el tamaño del JSON en MCP, CLI y chat BYOK sin perder identificadores, notas críticas,
 * valores permitidos (`enum`) ni las reglas reales del esquema de composición.
 */

type JsonRecord = Record<string, unknown>;
type PrimitiveValue = string | number | boolean;

// Tope de opciones que se incrustan en el esquema compacto (incluye los 16 `motion.entrance`, excluye `style`/`font`).
const maxCompactEnumLength = 18;
const omittedEnumFields = new Set(["style", "font"]);
// Umbral en caracteres para conservar notas breves completas (como "Es solo el dibujo. El texto va en otra capa.")
// y reducir párrafos largos a su primera oración en modo compacto.
const maxFullCompactNoteLength = 70;
const paletteSummaryNote = `${paletteColorLimits.min}–${paletteColorLimits.max} hex, ${paletteFontLimits.min}–${paletteFontLimits.max} fuentes/null.`;
// Formas cuyo nombre ya describe su función; sus notas detalladas siguen disponibles en `recurso` y modo completo.
const selfExplanatoryCompactNotes = new Set([
  "frame", "ovalFrame", "photoCorners", "spotlight", "speedLines", "polaroidFrame", "progressBar", "ratingStars", "blobWave",
  "handHeart", "handUnderline", "waxSeal", "washiTape",
]);

type CatalogStyleEntry = {
  id: string;
  label?: string;
  group?: string;
  paint?: "color" | "ink";
  note?: string;
  designDefaults?: Record<string, unknown>;
};

type CatalogStylesInput = {
  background: readonly CatalogStyleEntry[];
  photo: readonly CatalogStyleEntry[];
  badge: readonly CatalogStyleEntry[];
  logo: readonly CatalogStyleEntry[];
  text: readonly CatalogStyleEntry[];
  graphic: readonly CatalogStyleEntry[];
};

type CatalogImageEntry = {
  id: string;
  label: string;
  kind?: string;
  source?: string;
  facing?: string;
  tags?: readonly string[];
};

/**
 * Compacta la lista de imágenes del catálogo conservando `id`, `label`, `source` (si es del Kit),
 * `kind` cuando no es `"photo"` (por ejemplo `"logo"` del Kit de diseño) y `facing` cuando difiere
 * de `"front"` (orientación por defecto en > 70 % de los garabatos).
 * Con `omitTags: true` (listados generales largos sin `buscar`) omite `tags` para mantener el JSON ligero;
 * en búsquedas filtradas, lotes cortos y fichas `recurso`/`recursos` conserva `tags` completos.
 */
export function compactCatalogImages(
  images: readonly CatalogImageEntry[],
  options: { omitTags?: boolean } = {},
) {
  return images.map(({ id, label, kind, source, facing, tags }) => ({
    id,
    label,
    ...(kind && kind !== "photo" ? { kind } : {}),
    ...(source ? { source } : {}),
    // Omite facing="front" (valor por defecto) para ahorrar bytes; conserva siempre "left" y "right".
    ...(facing && facing !== "front" ? { facing } : {}),
    ...(!options.omitTags && tags?.length ? { tags: [...tags] } : {}),
  }));
}

/**
 * Resume una nota de forma para el modo `compacto`: conserva íntegras las notas breves (<= 70 caracteres)
 * y reduce los párrafos largos a su primera oración para ahorrar kilobytes sin perder la pista principal.
 * La nota completa sigue disponible al pedir `recurso` / `recursos` o `formas` sin `compacto`.
 */
export function compactStyleNote(note: string): string {
  const trimmed = note.trim();
  if (trimmed.length <= maxFullCompactNoteLength) return trimmed;
  // Busca el primer punto de cierre de oración fuera de paréntesis (no corta decimales ni abreviaturas como "p. ej.").
  let depth = 0;
  for (let index = 0; index < trimmed.length; index += 1) {
    const ch = trimmed[index];
    if (ch === "(") depth += 1;
    else if (ch === ")" && depth > 0) depth -= 1;
    else if (ch === "." && depth === 0) {
      if (index === trimmed.length - 1) return trimmed;
      const next = trimmed[index + 1];
      const after = trimmed[index + 2] ?? "";
      // Cierra oración si tras el punto viene espacio y el inicio de otra frase (mayúscula, signo de apertura o dígito).
      if (next === " " && /[A-ZÁÉÍÓÚÑÜ¿¡0-9]/.test(after)) {
        return trimmed.slice(0, index + 1);
      }
    }
  }
  return trimmed;
}

/**
 * Compacta la sección `formas` agrupando los gráficos por familia (`Gráficos`, `Pinceladas`, `Reacciones`, etc.),
 * indicando con qué campo (`color` o `ink`) se pinta cada grupo en `paintByGroup`,
 * y reuniendo aparte solo las notas breves y valores por defecto que no se deducen del nombre del estilo.
 */
export function compactCatalogStyles(styles: CatalogStylesInput) {
  const graphicByGroup: Record<string, string[]> = {};
  const paintsByGroup: Record<string, Array<{ id: string; paint: "color" | "ink" }>> = {};
  const notes: Record<string, { note?: string; designDefaults?: Record<string, unknown> }> = {};

  // Registra notas resumidas o defaults de cualquier familia, omitiendo en compacto solo notas autoexplicativas sin defaults.
  const recordNote = (family: string, entry: CatalogStyleEntry) => {
    if (!entry.note && !entry.designDefaults) return;
    if (!entry.designDefaults && selfExplanatoryCompactNotes.has(entry.id)) return;
    const key = Object.hasOwn(notes, entry.id) ? `${family}:${entry.id}` : entry.id;
    notes[key] = {
      ...(entry.note ? { note: compactStyleNote(entry.note) } : {}),
      ...(entry.designDefaults ? { designDefaults: entry.designDefaults } : {}),
    };
  };

  for (const [family, list] of [
    ["background", styles.background],
    ["photo", styles.photo],
    ["badge", styles.badge],
    ["logo", styles.logo],
    ["text", styles.text],
  ] as const) {
    for (const entry of list) recordNote(family, entry);
  }

  for (const entry of styles.graphic) {
    // Las diagonales no llevan `group` en el catálogo; se agrupan juntas para mantener el mapa limpio.
    const group = entry.group ?? "Diagonales";
    if (!graphicByGroup[group]) graphicByGroup[group] = [];
    if (!paintsByGroup[group]) paintsByGroup[group] = [];
    graphicByGroup[group].push(entry.id);
    paintsByGroup[group].push({ id: entry.id, paint: entry.paint ?? graphicStylePaint(entry.id) });
    recordNote("graphic", entry);
  }

  // Resume el campo de pintura por grupo y solo emite excepciones individuales si algún estilo difiere de su grupo.
  const paintByGroup: Record<string, "color" | "ink"> = {};
  const paintOverrides: Record<string, "color" | "ink"> = {};
  for (const [group, entries] of Object.entries(paintsByGroup)) {
    const inkCount = entries.filter((entry) => entry.paint === "ink").length;
    const dominant: "color" | "ink" = inkCount > entries.length - inkCount ? "ink" : "color";
    paintByGroup[group] = dominant;
    for (const entry of entries) {
      if (entry.paint !== dominant) paintOverrides[entry.id] = entry.paint;
    }
  }

  return {
    background: styles.background.map((entry) => entry.id),
    photo: styles.photo.map((entry) => entry.id),
    badge: styles.badge.map((entry) => entry.id),
    logo: styles.logo.map((entry) => entry.id),
    text: styles.text.map((entry) => entry.id),
    graphic: graphicByGroup,
    paintByGroup,
    ...(Object.keys(paintOverrides).length ? { paintOverrides } : {}),
    notes,
  };
}

/** Comprueba si un valor desconocido es un objeto JSON indexable por clave. */
function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Resuelve referencias `$ref` locales (`#/$defs/...`) dentro del JSON Schema generado por Zod 4,
 * siguiendo cadenas de alias y protegiéndose contra posibles ciclos.
 */
function resolveRef(node: unknown, defs: JsonRecord): JsonRecord {
  if (!isRecord(node)) return {};
  let current: JsonRecord = node;
  const seen = new Set<string>();
  while (typeof current.$ref === "string" && current.$ref.startsWith("#/$defs/")) {
    const key = current.$ref.slice("#/$defs/".length);
    if (seen.has(key)) break;
    seen.add(key);
    const target = defs[key];
    if (!isRecord(target)) break;
    current = target;
  }
  return current;
}

/** Devuelve las variantes de un nodo `oneOf` o `anyOf` ya resueltas contra `$defs`. */
function variantsOf(node: unknown, defs: JsonRecord): JsonRecord[] {
  const resolved = resolveRef(node, defs);
  const raw = Array.isArray(resolved.oneOf)
    ? resolved.oneOf
    : Array.isArray(resolved.anyOf)
      ? resolved.anyOf
      : [];
  return raw.map((item) => resolveRef(item, defs));
}

/** Extrae listas de propiedades obligatorias y opcionales de un objeto JSON Schema. */
function objectFields(node: JsonRecord) {
  const props = isRecord(node.properties) ? Object.keys(node.properties) : [];
  const required = Array.isArray(node.required)
    ? node.required.filter((item): item is string => typeof item === "string")
    : [];
  const requiredSet = new Set(required);
  return {
    required,
    optional: props.filter((key) => !requiredSet.has(key)),
  };
}

/** Comprueba si un valor es un primitivo JSON admitido en una lista corta de valores permitidos. */
function isPrimitive(value: unknown): value is PrimitiveValue {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/**
 * Extrae una lista corta de valores permitidos (`enum`, unión de `const` o elementos de un arreglo)
 * directamente desde un nodo JSON Schema emitido por Zod 4.
 * Devuelve `undefined` cuando el campo es abierto o excede `maxCompactEnumLength`.
 */
function extractShortValues(node: unknown, defs: JsonRecord): PrimitiveValue[] | undefined {
  const resolved = resolveRef(node, defs);
  if (Array.isArray(resolved.enum) && resolved.enum.length > 0 && resolved.enum.length <= maxCompactEnumLength
    && resolved.enum.every(isPrimitive)) {
    return [...resolved.enum];
  }
  if (resolved.type === "array" && resolved.items) {
    return extractShortValues(resolved.items, defs);
  }
  const variants = variantsOf(resolved, defs);
  if (variants.length > 0) {
    // Ignora la variante `null` para extraer los valores útiles de campos opcionales o anulables.
    const nonNull = variants.filter((variant) => variant.type !== "null");
    if (nonNull.length === 1) return extractShortValues(nonNull[0], defs);
    if (nonNull.length > 0 && nonNull.length <= maxCompactEnumLength && nonNull.every((variant) => isPrimitive(variant.const))) {
      return nonNull.map((variant) => variant.const as PrimitiveValue);
    }
    // En arreglos de uniones discriminadas por `op` (como `retouch.actions`), extrae los nombres de sub-operación.
    const ops = nonNull
      .map((variant) => {
        const props = isRecord(variant.properties) ? variant.properties : undefined;
        const opNode = props ? resolveRef(props.op, defs) : undefined;
        return opNode && typeof opNode.const === "string" ? opNode.const : undefined;
      })
      .filter((op): op is string => Boolean(op));
    if (ops.length === nonNull.length && ops.length > 0 && ops.length <= maxCompactEnumLength) {
      return ops;
    }
  }
  return undefined;
}

/**
 * Recorre las propiedades de un objeto JSON Schema y reúne únicamente los campos con listas cortas
 * de valores permitidos (excluyendo listas largas como `style` y `font` que tienen sección propia).
 */
function extractFieldValues(
  properties: JsonRecord,
  defs: JsonRecord,
  options: { skip?: ReadonlySet<string>; prefix?: string } = {},
): Record<string, PrimitiveValue[]> {
  const values: Record<string, PrimitiveValue[]> = {};
  for (const [key, rawNode] of Object.entries(properties)) {
    if (options.skip?.has(key) || omittedEnumFields.has(key)) continue;
    const short = extractShortValues(rawNode, defs);
    if (short) {
      values[options.prefix ? `${options.prefix}.${key}` : key] = short;
    }
  }
  return values;
}

/**
 * Extrae el rango numérico compacto (`"min..max"`, `">min..max"` o `"int min..max"`) de un nodo
 * JSON Schema emitido por Zod 4, conservando los límites declarados en el propio nodo aunque
 * incluya un `$ref` hermano (como ocurre con `reused: "ref"` en Zod 4) y desenvolviendo uniones opcionales.
 */
function extractNumericRange(node: unknown, defs: JsonRecord): string | undefined {
  if (!isRecord(node)) return undefined;
  const hasOwnBounds = typeof node.minimum === "number"
    || typeof node.exclusiveMinimum === "number"
    || typeof node.maximum === "number"
    || typeof node.exclusiveMaximum === "number";
  // Prioriza los límites propios del nodo antes de seguir `$ref`, porque Zod 4 conserva min/max en el nodo padre.
  const resolved = hasOwnBounds ? node : resolveRef(node, defs);
  const variants = variantsOf(resolved, defs);
  if (variants.length > 0 && !hasOwnBounds) {
    const nonNull = variants.filter((variant) => variant.type !== "null");
    if (nonNull.length === 1) return extractNumericRange(nonNull[0], defs);
    return undefined;
  }
  const type = typeof resolved.type === "string" ? resolved.type : resolveRef(node, defs).type;
  if (type !== "number" && type !== "integer") return undefined;
  const hasMin = typeof resolved.minimum === "number" && Math.abs(resolved.minimum) < 1e9;
  const hasExMin = typeof resolved.exclusiveMinimum === "number" && Math.abs(resolved.exclusiveMinimum) < 1e9;
  const hasMax = typeof resolved.maximum === "number" && Math.abs(resolved.maximum) < 1e9;
  const hasExMax = typeof resolved.exclusiveMaximum === "number" && Math.abs(resolved.exclusiveMaximum) < 1e9;
  if (!hasMin && !hasExMin && !hasMax && !hasExMax) return undefined;
  // Omite rangos triviales sin cota superior (`>0`) o estándar `0..1` en `layerSet` cuando se solicita `skipTrivial`.
  const prefix = type === "integer" ? "i:" : "";
  const minPart = hasMin ? `${resolved.minimum}` : hasExMin ? `>${resolved.exclusiveMinimum}` : "";
  const maxPart = hasMax ? `${resolved.maximum}` : hasExMax ? `<${resolved.exclusiveMaximum}` : "";
  if (minPart && maxPart) return `${prefix}${minPart}..${maxPart}`;
  if (minPart) return `${prefix}${hasExMin ? minPart : `>=${minPart}`}`;
  return `${prefix}${hasExMax ? maxPart : `<=${maxPart}`}`;
}

// Rangos obvios o repetitivos que se omiten en el esquema compacto para mantener la consulta ligera bajo 18 KB.
const trivialCompactRanges = new Set(["0..1", ">0"]);

/**
 * Recorre las propiedades de un objeto JSON Schema y reúne únicamente los rangos numéricos
 * acotados y útiles (por ejemplo `density: "i:3..60"` o `tracking: "0..30"`), omitiendo
 * centinelas gigantes de Zod y opcionalmente factores `0..1` / `>0` para no inflar el JSON.
 */
function extractFieldRanges(
  properties: JsonRecord,
  defs: JsonRecord,
  options: { skip?: ReadonlySet<string>; prefix?: string; skipTrivial?: boolean } = {},
): Record<string, string> {
  const ranges: Record<string, string> = {};
  for (const [key, rawNode] of Object.entries(properties)) {
    if (options.skip?.has(key)) continue;
    const range = extractNumericRange(rawNode, defs);
    if (!range) continue;
    if (options.skipTrivial && trivialCompactRanges.has(range)) continue;
    ranges[options.prefix ? `${options.prefix}.${key}` : key] = range;
  }
  return ranges;
}

/**
 * Compacta una lista de rangos fusionando pares de ejes idénticos (`*OffsetX` + `*OffsetY` -> `*OffsetXY`)
 * para ahorrar bytes sin perder ningún límite real.
 */
function compactAxisRanges(ranges: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  const consumed = new Set<string>();
  for (const [key, val] of Object.entries(ranges)) {
    if (consumed.has(key)) continue;
    if (key.endsWith("OffsetX")) {
      const yKey = `${key.slice(0, -1)}Y`;
      if (ranges[yKey] === val) {
        result[`${key.slice(0, -1)}XY`] = val;
        consumed.add(yKey);
        continue;
      }
    }
    result[key] = val;
  }
  return result;
}

/**
 * Extrae la estructura real de `palette` (propiedades obligatorias/opcionales y si admite `null`)
 * desde el JSON Schema generado por Zod para evitar que una IA adivine los nombres `colors` y `fonts`.
 */
function extractPaletteSummary(node: unknown, defs: JsonRecord) {
  const resolved = resolveRef(node, defs);
  const variants = variantsOf(resolved, defs);
  const nullable = resolved.type === "null" || variants.some((variant) => variant.type === "null");
  const objectVariant = isRecord(resolved.properties)
    ? resolved
    : variants.find((variant) => isRecord(variant.properties));
  if (objectVariant) {
    const { required, optional } = objectFields(objectVariant);
    return {
      required,
      ...(optional.length ? { optional } : {}),
      nullable,
      note: paletteSummaryNote,
    };
  }
  // Respaldo defensivo cuando se invoca con un esquema de prueba mínimo sin detallar `palette`.
  return {
    required: ["colors", "fonts"],
    nullable: true,
    note: paletteSummaryNote,
  };
}

/**
 * Extrae las formas compactas de un arreglo de sub-acciones discriminadas por `op` (como `retouch.actions`),
 * devolviendo los campos obligatorios, opcionales y valores permitidos de cada sub-acción.
 */
function extractActionShapes(node: unknown, defs: JsonRecord) {
  const resolved = resolveRef(node, defs);
  if (resolved.type !== "array" || !resolved.items) return undefined;
  const variants = variantsOf(resolved.items, defs);
  if (!variants.length) return undefined;
  const shapes: Record<string, { required: string[]; optional: string[]; values?: Record<string, PrimitiveValue[]> }> = {};
  const skipOp = new Set(["op"]);
  for (const variant of variants) {
    const props = isRecord(variant.properties) ? variant.properties : undefined;
    const opNode = props ? resolveRef(props.op, defs) : undefined;
    const opName = opNode && typeof opNode.const === "string" ? opNode.const : undefined;
    if (!opName || !props) return undefined;
    const { required, optional } = objectFields(variant);
    const values = extractFieldValues(props, defs, { skip: skipOp });
    shapes[opName] = {
      required: required.filter((key) => key !== "op"),
      optional,
      ...(Object.keys(values).length ? { values } : {}),
    };
  }
  return Object.keys(shapes).length ? shapes : undefined;
}

/**
 * Extrae la lista de campos de un objeto `set` específico de una operación (como `style-word.set`)
 * cuando difiere del `layerSet` general, indicando además si acepta `null`.
 */
function extractCustomSetFields(node: unknown, defs: JsonRecord) {
  const resolved = resolveRef(node, defs);
  const variants = variantsOf(resolved, defs);
  const nullable = resolved.type === "null" || variants.some((variant) => variant.type === "null");
  const objectVariant = isRecord(resolved.properties)
    ? resolved
    : variants.find((variant) => isRecord(variant.properties));
  if (!objectVariant || !isRecord(objectVariant.properties)) return undefined;
  const fields = Object.keys(objectVariant.properties);
  return fields.length ? { fields, nullable } : undefined;
}

/**
 * Resume el JSON Schema completo de `compositionSchema` en una guía estructural compacta.
 *
 * Se deriva directamente del esquema real emitido por Zod (resolviendo `$defs`) para que nunca
 * quede desincronizado cuando se agreguen operaciones, campos o valores permitidos en `model.ts`.
 */
export function compactCatalogSchema(fullSchema: unknown) {
  const root = isRecord(fullSchema) ? fullSchema : {};
  const defs = isRecord(root.$defs) ? root.$defs : {};
  const rootProps = isRecord(root.properties) ? root.properties : {};

  // 1. Variantes admitidas en `base` (template, blank, qroma, current).
  const base: Record<string, { required: string[]; optional: string[]; note?: string }> = {};
  for (const variant of variantsOf(rootProps.base, defs)) {
    const props = isRecord(variant.properties) ? variant.properties : {};
    const typeNode = resolveRef(props.type, defs);
    const typeName = typeof typeNode.const === "string" ? typeNode.const : undefined;
    if (!typeName) continue;
    const { required, optional } = objectFields(variant);
    base[typeName] = {
      required: required.filter((key) => key !== "type"),
      optional,
      ...(typeof variant.description === "string" ? { note: variant.description } : {}),
    };
  }

  // 2. Operaciones admitidas en `changes`, sus valores permitidos cortos y propiedades de `set`.
  const changesNode = resolveRef(rootProps.changes, defs);
  const operations: Record<
    string,
    {
      required: string[];
      optional: string[];
      values?: Record<string, PrimitiveValue[]>;
      ranges?: Record<string, string>;
      setFields?: string[];
      setNullable?: boolean;
      actionShapes?: Record<string, { required: string[]; optional: string[]; values?: Record<string, PrimitiveValue[]> }>;
      note?: string;
    }
  > = {};
  let setNode: JsonRecord = {};
  const skipOpKey = new Set(["op"]);

  for (const variant of variantsOf(changesNode.items, defs)) {
    const props = isRecord(variant.properties) ? variant.properties : {};
    const opNode = resolveRef(props.op, defs);
    const opName = typeof opNode.const === "string" ? opNode.const : undefined;
    if (!opName) continue;
    const { required, optional } = objectFields(variant);
    const values = extractFieldValues(props, defs, { skip: skipOpKey });
    // Evita repetir el arreglo de 9 pivotes en add, edit y operaciones de grupo cuando rotate ya publica `pivot`.
    if (opName !== "rotate") delete values.pivot;
    // Publica rangos numéricos únicamente en operaciones con límites cortos útiles (evita centinelas y repeticiones).
    const usefulOpRanges = opName === "fit-container" || opName === "connect" || opName === "distribute" || opName === "choreograph";
    const ranges = usefulOpRanges ? extractFieldRanges(props, defs, { skip: skipOpKey, skipTrivial: true }) : {};
    // Para operaciones con `set` distinto de `layerSet` (como `style-word`), publica sus propios campos permitidos.
    const customSet = opName !== "edit" && opName !== "add" && props.set
      ? extractCustomSetFields(props.set, defs)
      : undefined;
    // Para operaciones con sub-acciones discriminadas (como `retouch.actions`), publica la forma de cada acción.
    const actionShapes = props.actions ? extractActionShapes(props.actions, defs) : undefined;
    const redundantOpNotes = new Set(["rotate", "transform-layers", "fit-container"]);
    const compactNote = typeof variant.description === "string" && !redundantOpNotes.has(opName)
      ? (opName === "anchor"
        ? "Ancla a to (word/line/zone, fitWidth)."
        : compactStyleNote(variant.description))
      : undefined;
    operations[opName] = {
      required: required.filter((key) => key !== "op"),
      optional,
      ...(Object.keys(values).length ? { values } : {}),
      ...(Object.keys(ranges).length ? { ranges } : {}),
      ...(customSet ? { setFields: customSet.fields, ...(customSet.nullable ? { setNullable: true } : {}) } : {}),
      ...(actionShapes ? { actionShapes } : {}),
      ...(compactNote ? { note: compactNote } : {}),
    };
    if ((opName === "edit" || (opName === "add" && !Object.keys(setNode).length)) && props.set) {
      setNode = resolveRef(props.set, defs);
    }
  }

  // 3. Campos disponibles en `set`, separando los objetos anidados `design`, `connector` y `motion` con sus enums/rangos.
  const propsOf = (node: unknown): JsonRecord => {
    const obj = variantsOf(node, defs).find((v) => isRecord(v.properties)) ?? resolveRef(node, defs);
    return isRecord(obj.properties) ? obj.properties : {};
  };
  const setProps = propsOf(setNode);
  const [designProps, connectorProps, motionProps, rootMotionProps] = [
    propsOf(setProps.design), propsOf(setProps.connector), propsOf(setProps.motion), propsOf(rootProps.motion),
  ];
  const nestedSkip = new Set(["design", "connector", "motion"]);
  const layerSetValues = {
    ...extractFieldValues(setProps, defs, { skip: nestedSkip }),
    ...extractFieldValues(designProps, defs, { prefix: "design" }),
    ...extractFieldValues(connectorProps, defs, { prefix: "connector" }),
    ...extractFieldValues(motionProps, defs, { prefix: "motion" }),
  };
  const rawLayerRanges = compactAxisRanges({
    ...extractFieldRanges(setProps, defs, { skip: nestedSkip, skipTrivial: true }),
    ...extractFieldRanges(designProps, defs, { skipTrivial: true }),
    ...Object.fromEntries(Object.entries(extractFieldRanges(connectorProps, defs, { skipTrivial: true })).map(([k, v]) => [`connector.${k}`, v])),
    ...Object.fromEntries(Object.entries(extractFieldRanges(motionProps, defs, { skipTrivial: true })).map(([k, v]) => [`motion.${k}`, v])),
  });
  const omittedRanges = new Set(["fontSize", "arcStart", "chartHighlightIndex", "reflectionOpacity", "reflectionHeight", "photoBrightness", "photoContrast", "photoSaturation"]);
  const layerSetRanges: Record<string, string> = Object.fromEntries(Object.entries(rawLayerRanges).filter(([k]) => !omittedRanges.has(k)));
  if (rawLayerRanges.photoBrightness && rawLayerRanges.photoBrightness === rawLayerRanges.photoContrast && rawLayerRanges.photoContrast === rawLayerRanges.photoSaturation) layerSetRanges.photoTone = rawLayerRanges.photoBrightness;
  const rootMotion = Object.keys(rootMotionProps).length
    ? { fields: Object.keys(rootMotionProps), values: extractFieldValues(rootMotionProps, defs), ranges: extractFieldRanges(rootMotionProps, defs, { skipTrivial: true }), nullable: true }
    : undefined;
  return {
    note: "i:=entero; 0..1.",
    root: objectFields(root),
    base,
    palette: extractPaletteSummary(rootProps.palette, defs),
    ...(rootMotion ? { motion: rootMotion } : {}),
    operations,
    subSchemas: compactDesignSubSchemas(),
    layerSet: {
      fields: Object.keys(setProps), design: Object.keys(designProps), connector: Object.keys(connectorProps), motion: Object.keys(motionProps),
      connectorNote: "set.connector usa proporciones de 0 a 1 (connect usa píxeles).",
      ...(Object.keys(layerSetValues).length ? { values: layerSetValues } : {}),
      ...(Object.keys(layerSetRanges).length ? { ranges: layerSetRanges } : {}),
      partialMergeInEdit: ["design", "connector", "motion"],
    },
  };
}
