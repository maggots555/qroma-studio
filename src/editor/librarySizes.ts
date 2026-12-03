import type { TemplateDocument } from "./model";
import type { LibraryOrder } from "./libraryOrder";

export type TemplateSizeGroup = {
  key: string;
  width: number;
  height: number;
  documents: TemplateDocument[];
};

const byName = new Intl.Collator("es-MX");

/** Lee el instante de creación. Sin fecha, el documento queda detrás de los que sí la tienen. */
export function createdTime(doc: TemplateDocument) {
  const time = doc.createdAt ? Date.parse(doc.createdAt) : Number.NaN;
  return Number.isFinite(time) ? time : 0;
}

/** Compara del más reciente al más antiguo. Si empatan, el nombre en español desempata. */
export function compareByNewest(a: TemplateDocument, b: TemplateDocument) {
  return createdTime(b) - createdTime(a) || byName.compare(a.name, b.name);
}

/** Agrupa los documentos por ancho y alto en píxeles. Dentro, lo más nuevo va primero salvo un orden guardado a mano. */
export function groupTemplatesBySize(documents: readonly TemplateDocument[], order: LibraryOrder): TemplateSizeGroup[] {
  // El tamaño del grupo no cambia. Dentro, la fecha manda y el nombre solo desempata.
  const ordered = [...documents].sort((a, b) =>
    a.width - b.width || a.height - b.height || compareByNewest(a, b),
  );
  const groups = new Map<string, TemplateSizeGroup>();
  for (const doc of ordered) {
    const { width, height } = doc;
    // La clave incluye ambas medidas para distinguir dos formatos con el mismo ancho.
    const key = width + "x" + height;
    const group = groups.get(key);
    if (group) group.documents.push(doc);
    else groups.set(key, { key, width, height, documents: [doc] });
  }
  for (const group of groups.values()) {
    const saved = order[group.key];
    if (!saved) continue;
    const positions = new Map(saved.map((id, index) => [id, index]));
    // Lo que no estaba en el orden guardado es más nuevo y se pone delante. El resto conserva su lugar.
    group.documents.sort((a, b) => {
      const left = positions.get(a.id);
      const right = positions.get(b.id);
      if (left == null || right == null) {
        if (left == null && right == null) return compareByNewest(a, b);
        return left == null ? -1 : 1;
      }
      return left - right;
    });
  }
  return [...groups.values()];
}

/**
 * Mueve una plantilla a la posición visible de otra. Conserva las posiciones de las tarjetas
 * ocultas por la búsqueda o por estar archivadas y devuelve el orden completo de esa medida.
 */
export function moveVisibleTemplates(
  documents: readonly TemplateDocument[],
  visible: readonly TemplateDocument[],
  from: string,
  to: string,
): string[] | null {
  const ids = new Set(visible.map(({ id }) => id));
  const moving = documents.filter(({ id }) => ids.has(id)).map(({ id }) => id);
  const start = moving.indexOf(from);
  const end = moving.indexOf(to);
  if (start < 0 || end < 0 || start === end) return null;
  // Cambia solo la secuencia de las tarjetas visibles y la coloca en los mismos espacios del grupo completo.
  moving.splice(start, 1);
  moving.splice(end, 0, from);
  let index = 0;
  return documents.map(({ id }) => ids.has(id) ? moving[index++] : id);
}
