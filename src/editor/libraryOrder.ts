import { z } from "zod";

const key = "qroma-library-order";
// Cada entrada guarda las claves de las plantillas en el orden elegido para una medida.
const orderSchema = z.record(z.string().regex(/^\d+x\d+$/), z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)));

export type LibraryOrder = z.infer<typeof orderSchema>;

/** Recupera el orden de la Biblioteca de este navegador. Si falta o es inválido, usa el orden inicial. */
export function readLibraryOrder(): LibraryOrder {
  try {
    const saved = orderSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "{}"));
    return saved.success ? saved.data : {};
  } catch {
    return {};
  }
}

/** Guarda el orden de una medida y devuelve si quedó escrito en el navegador. */
export function saveLibraryOrder(size: string, ids: string[]): boolean {
  try {
    // Lee la preferencia actual para conservar cambios que otra pestaña hizo en otras medidas.
    localStorage.setItem(key, JSON.stringify({ ...readLibraryOrder(), [size]: ids }));
    return true;
  } catch {
    return false;
  }
}
