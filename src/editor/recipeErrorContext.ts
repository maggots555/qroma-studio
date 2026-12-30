/**
 * Formatea mensajes de error claros para operaciones de receta y láminas de serie.
 * Incluye siempre el índice humano del paso, el tipo de operación, la capa o grupo involucrado
 * y, dentro de una serie, la lámina exacta y si el cambio provenía de `shared` o de `slides[i].changes`.
 *
 * Se mantiene libre de imports para cargarse directamente en Node puro desde `scripts/qroma-render.mjs`.
 */

type LayerRefLike = string | { id: string };

type ChangeSummaryInput = {
  op: string;
  layer?: LayerRefLike;
  name?: string;
  group?: string;
  to?: LayerRefLike;
};

/** Convierte una referencia de capa (nombre o `{ id }`) en una etiqueta legible para mensajes de error. */
function formatLayerRef(ref: LayerRefLike | undefined): string | null {
  if (typeof ref === "string" && ref.trim()) return `capa «${ref}»`;
  if (ref && typeof ref === "object" && "id" in ref && typeof ref.id === "string" && ref.id.trim()) {
    return `capa id «${ref.id}»`;
  }
  return null;
}

/** Describe brevemente el objetivo del cambio (capa, nombre nuevo o grupo) para localizarlo al instante. */
function describeChangeTarget(change: ChangeSummaryInput): string | null {
  const layerLabel = formatLayerRef(change.layer);
  if (layerLabel) return layerLabel;
  if (change.op === "add" && typeof change.name === "string" && change.name.trim()) {
    return `capa «${change.name}»`;
  }
  if (typeof change.group === "string" && change.group.trim()) {
    return `grupo «${change.group}»`;
  }
  if (change.op === "group" && typeof change.name === "string" && change.name.trim()) {
    return `grupo «${change.name}»`;
  }
  return null;
}

/**
 * Construye el mensaje de error de un paso fallido dentro de `changes` de una receta.
 * Recibe el índice desde 0, el cambio ejecutado y el error capturado.
 */
export function formatChangeError(index: number, change: ChangeSummaryInput, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const target = describeChangeTarget(change);
  const detail = target ? `${change.op} · ${target}` : change.op;
  return `Cambio ${index + 1} (${detail}): ${message}`;
}

/** Traduce una línea `"Cambio N (...)"` a su índice local en `shared` o en la lámina actual. */
function contextualizeChangeLine(line: string, sharedCount: number): string {
  if (sharedCount <= 0) return line;
  const match = /^Cambio (\d+) \(([^)]+)\): (.*)$/s.exec(line);
  if (!match) return line;
  const globalIndex = Number(match[1]);
  const detail = match[2];
  const reason = match[3];
  if (globalIndex <= sharedCount) {
    return `Cambio ${globalIndex} de shared (${detail}): ${reason}`;
  }
  const localIndex = globalIndex - sharedCount;
  return `Cambio ${localIndex} de la lámina (paso ${globalIndex} en total, ${detail}): ${reason}`;
}

/**
 * Envuelve un error ocurrido al medir o componer una lámina de una serie, agregando el número y nombre
 * de la lámina y traduciendo el índice global del cambio a su posición real en `shared` o en la lámina.
 */
export function formatSeriesSlideError(
  slideNumber: number,
  slideName: string,
  error: unknown,
  sharedCount = 0,
): string {
  const raw = (error instanceof Error ? error.message : String(error))
    // Retira pilas o logs de Playwright antes de agrupar varias láminas para que `errorMessage` no corte las siguientes.
    .split(/\n\s*(?:at |Call log:)/, 1)[0]
    .replace(/^(?:page\.evaluate:\s*)?(?:Error:\s*)?/i, "")
    .trim();
  const prefix = `Lámina ${slideNumber} («${slideName}»)`;
  // Evita envolver dos veces si la capa superior volvió a capturar el mismo error ya contextualizado.
  if (raw.startsWith(`${prefix} ·`)) return raw;

  // Cuando la receta acumuló varios errores de cambios en la misma lámina, traduce cada viñeta conservando todo el detalle.
  if (raw.includes("\n- Cambio ")) {
    const lines = raw.split("\n").map((line) => (
      line.startsWith("- Cambio ") ? `- ${contextualizeChangeLine(line.slice(2), sharedCount)}` : line
    ));
    return `${prefix} · ${lines.join("\n")}`;
  }

  // Cuando la receta individual falló en "Cambio N (...)", indica si N pertenece a shared o a la lámina.
  const singleTranslated = contextualizeChangeLine(raw, sharedCount);
  if (singleTranslated !== raw) return `${prefix} · ${singleTranslated}`;

  // Cuando la receta falló en la validación de esquema (`changes.N.campo`), traduce N a `shared` o `slides[i].changes`.
  if (sharedCount > 0 && /\bchanges\.(\d+)\b/.test(raw)) {
    const translated = raw.replace(/\bchanges\.(\d+)\b/g, (_full, indexText: string) => {
      const idx = Number(indexText);
      return idx < sharedCount
        ? `shared[${idx}]`
        : `slides[${slideNumber - 1}].changes[${idx - sharedCount}]`;
    });
    return `${prefix} · ${translated}`;
  }
  return `${prefix} · ${raw}`;
}

/**
 * Formatea una lista acumulada de errores ocurridos en varios pasos no destructivos (p. ej. `style-word`)
 * dentro de una misma receta o lámina para corregirlos todos en una sola pasada.
 */
export function formatAggregatedChangeErrors(errors: readonly string[]): string {
  if (errors.length === 1) return errors[0];
  return `Se encontraron ${errors.length} errores en los cambios:\n${errors.map((err) => `- ${err}`).join("\n")}`;
}

/**
 * Formatea una lista acumulada de errores ocurridos al validar o componer láminas de una serie.
 * Si solo falló una lámina, devuelve su mensaje directo para conservar compatibilidad;
 * si fallaron varias, los agrupa con viñetas para corregir todas en una sola vuelta.
 */
export function formatAggregatedSeriesErrors(errors: readonly string[]): string {
  if (errors.length === 1) return errors[0];
  return `Se encontraron ${errors.length} láminas con errores en la serie:\n${errors.map((err) => `- ${err}`).join("\n")}`;
}
