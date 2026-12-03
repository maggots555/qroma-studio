import { registerHooks } from "node:module";
import { extname } from "node:path";

/**
 * Deja que Node cargue el TypeScript del editor sin pedir la extensión en cada import.
 * El código del navegador no la escribe. Esta suite rápida sí la necesita.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    if (relative && !extname(specifier)) return nextResolve(`${specifier}.ts`, context);
    return nextResolve(specifier, context);
  },
});
