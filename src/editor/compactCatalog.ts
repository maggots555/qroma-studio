/**
 * Compactadores puros para las secciones más pesadas del catálogo (`fotos`, `formas` y `esquema`).
 *
 * Reducen el tamaño del JSON en MCP, CLI y chat BYOK sin perder identificadores, notas críticas
 * ni las reglas reales del esquema de composición.
 */

type JsonRecord = Record<string, unknown>;

type CatalogStyleEntry = {
  id: string;
  label?: string;
  group?: string;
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
};

/**
 * Compacta la lista de imágenes del catálogo conservando `id`, `label`, `source` (si es del Kit)
 * y `kind` cuando no es `"photo"` (por ejemplo `"logo"` del Kit de diseño) para evitar que una receta
 * inserte un logo propio como capa `photo`.
 * Omite fichas de píxeles (`crop`, `opaqueBounds`, `note`) para que el agente elija rápido y luego consulte
 * `recurso` o `recursos` con `vistaPrevia: true` solo sobre las imágenes candidatas.
 */
export function compactCatalogImages(images: readonly CatalogImageEntry[]) {
  return images.map(({ id, label, kind, source }) => ({
    id,
    label,
    ...(kind && kind !== "photo" ? { kind } : {}),
    ...(source ? { source } : {}),
  }));
}

/**
 * Compacta la sección `formas` agrupando los gráficos por familia (`Gráficos`, `Pinceladas`, `Reacciones`, etc.)
 * y reuniendo aparte solo las notas y valores por defecto que no se deducen del nombre del estilo.
 */
export function compactCatalogStyles(styles: CatalogStylesInput) {
  const graphicByGroup: Record<string, string[]> = {};
  const notes: Record<string, { note?: string; designDefaults?: Record<string, unknown> }> = {};

  // Registra notas o defaults de cualquier familia para que agregar `note` en background, badge, photo o logo no se pierda.
  const recordNote = (family: string, entry: CatalogStyleEntry) => {
    if (!entry.note && !entry.designDefaults) return;
    const key = Object.hasOwn(notes, entry.id) ? `${family}:${entry.id}` : entry.id;
    notes[key] = {
      ...(entry.note ? { note: entry.note } : {}),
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
    graphicByGroup[group].push(entry.id);
    recordNote("graphic", entry);
  }

  return {
    background: styles.background.map((entry) => entry.id),
    photo: styles.photo.map((entry) => entry.id),
    badge: styles.badge.map((entry) => entry.id),
    logo: styles.logo.map((entry) => entry.id),
    text: styles.text.map((entry) => entry.id),
    graphic: graphicByGroup,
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

/**
 * Resume el JSON Schema completo de `compositionSchema` en una guía estructural compacta.
 *
 * Se deriva directamente del esquema real emitido por Zod (resolviendo `$defs`) para que nunca
 * quede desincronizado cuando se agreguen operaciones o campos nuevos en `model.ts`.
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

  // 2. Operaciones admitidas en `changes` y propiedades compartidas de `set`.
  const changesNode = resolveRef(rootProps.changes, defs);
  const operations: Record<string, { required: string[]; optional: string[]; note?: string }> = {};
  let setNode: JsonRecord = {};

  for (const variant of variantsOf(changesNode.items, defs)) {
    const props = isRecord(variant.properties) ? variant.properties : {};
    const opNode = resolveRef(props.op, defs);
    const opName = typeof opNode.const === "string" ? opNode.const : undefined;
    if (!opName) continue;
    const { required, optional } = objectFields(variant);
    operations[opName] = {
      required: required.filter((key) => key !== "op"),
      optional,
      ...(typeof variant.description === "string" ? { note: variant.description } : {}),
    };
    if ((opName === "edit" || (opName === "add" && !Object.keys(setNode).length)) && props.set) {
      setNode = resolveRef(props.set, defs);
    }
  }

  // 3. Campos disponibles en `set`, separando los objetos anidados `design` y `connector`.
  const setProps = isRecord(setNode.properties) ? setNode.properties : {};
  const designNode = resolveRef(setProps.design, defs);
  const connectorNode = resolveRef(setProps.connector, defs);
  const designFields = isRecord(designNode.properties) ? Object.keys(designNode.properties) : [];
  const connectorFields = isRecord(connectorNode.properties) ? Object.keys(connectorNode.properties) : [];

  return {
    note: "Resumen compacto derivado del esquema oficial. En edit, set.design y set.connector se combinan de forma parcial con la capa actual (solo envía los campos que cambian). Pide parte: 'esquema' sin compacto si necesitas rangos y patrones completos.",
    root: objectFields(root),
    base,
    palette: "Acuerdo opcional de 2 a 5 colores hex (#rrggbb) y 1 o 2 fuentes del catálogo, o null para quitarlo.",
    operations,
    layerSet: {
      fields: Object.keys(setProps),
      design: designFields,
      connector: connectorFields,
      partialMergeInEdit: ["design", "connector"],
      stylesNote: "Consulta los estilos válidos en parte: 'formas' y las fuentes en parte: 'fuentes'.",
    },
  };
}
