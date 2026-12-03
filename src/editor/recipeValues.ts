/** Quita acentos y mayúsculas para reconocer un alias, no para guardarlo. */
export function fold(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Junta colorB, color_2 y color-b en la misma clave de alias. */
export function aliasKey(value: string) {
  return fold(value).replace(/[_-]/g, "");
}

/** Un objeto plano. Un arreglo o un valor suelto no se recorre como receta. */
export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
