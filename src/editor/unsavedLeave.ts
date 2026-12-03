import type { TemplateDocument } from "./model";

/** Por qué salir del lienzo debe esperar una decisión. */
export type UnsavedKind = "scratch" | "draft" | "failed";

/**
 * Decide si hay que preguntar antes de dejar el lienzo.
 * Pregunta solo si el cambio no es la plantilla guardada o si el guardado falló.
 * Recibe si es un borrador fuera de la biblioteca, si falló la escritura y si el lienzo
 * difiere de la última versión confirmada. Devuelve el motivo, o null si se puede salir.
 */
export function unsavedLeave(input: {
  scratch: boolean;
  failed: boolean;
  differs: boolean;
}): UnsavedKind | null {
  // Un borrador nuevo todavía no es una plantilla. Guardar o descartar es la única salida.
  if (input.scratch) return "scratch";
  // La biblioteca no recibió la escritura. No se trata como un cambio ya publicado.
  if (input.failed) return "failed";
  // El lienzo avanzó respecto a la plantilla confirmada. El autoguardado del chat no cuenta.
  if (input.differs) return "draft";
  return null;
}

/**
 * Arma el motivo para salir a partir del lienzo abierto.
 * Un borrador sin tarjeta en la biblioteca es scratch hasta que la persona pulse Guardar plantilla.
 */
export function canvasLeaveKind(input: {
  /** Falso cuando el Editor está apagado. No hay un lienzo que la persona esté editando. */
  editorOpen: boolean;
  canvas: TemplateDocument;
  inLibrary: (id: string) => boolean;
  scratchId: string | null;
  failed: boolean;
  saved: TemplateDocument | undefined;
}): UnsavedKind | null {
  // El recargo conserva la muestra o un borrador recordado. Si el Editor sigue apagado, eso no es un cambio abierto.
  if (!input.editorOpen) return null;
  const scratch = Boolean(input.scratchId && !input.inLibrary(input.scratchId));
  return unsavedLeave({
    scratch,
    failed: input.failed,
    differs: Boolean(input.saved) && !canvasMatchesSaved(input.saved, input.canvas),
  });
}

/**
 * Dice si el lienzo es la misma plantilla confirmada.
 * Ordena las claves para que un objeto reconstruido no parezca un cambio.
 */
export function canvasMatchesSaved(saved: TemplateDocument | undefined, canvas: TemplateDocument) {
  if (!saved || saved.id !== canvas.id) return false;
  return stable(saved) === stable(canvas);
}

/** Convierte un valor a texto con las claves ordenadas, para comparar documentos. */
function stable(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

/** Ordena las claves de un objeto. Los arreglos conservan su orden porque es parte del anuncio. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>).sort().map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}
