/**
 * Decide qué abre el editor al arrancar, sin leer almacenamiento ni pintar el lienzo.
 * El editor junta los datos y ejecuta el paso. Así un recargo no elige una muestra por su cuenta.
 */

/** El paso que el editor ejecuta después de leer catálogo y borrador local. */
export type StartupStep = "scratch" | "last" | "library";

/**
 * Hechos ya leídos de la pestaña y la biblioteca local.
 * scratchOutsideLibrary es un borrador local cuyo id todavía no está en la biblioteca.
 * editorClosed indica que el usuario cerró el editor a propósito en esta pestaña.
 * hasInitial indica si hay un último diseño o una muestra disponible en el catálogo.
 */
export type StartupFacts = {
  scratchOutsideLibrary: boolean;
  editorClosed: boolean;
  hasInitial: boolean;
};

/**
 * Elige qué pantalla mostrar al arrancar.
 * scratch abre el borrador local sin guardar y muestra el lienzo.
 * last recupera el último diseño con la galería al frente.
 * library deja la biblioteca sola sin inventar un anuncio nuevo.
 */
export function planStartup(facts: StartupFacts): StartupStep {
  // Un borrador local que todavía no entra a la biblioteca tiene prioridad sobre el último diseño.
  if (facts.scratchOutsideLibrary) return "scratch";
  // Sin cierre a propósito, recupera el último diseño con la galería al frente.
  if (!facts.editorClosed && facts.hasInitial) return "last";
  // Cierre a propósito o biblioteca vacía: la galería queda sola.
  return "library";
}
