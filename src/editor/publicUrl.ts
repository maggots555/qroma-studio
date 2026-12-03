/**
 * Ruta de un archivo de public/ respetando la base del sitio.
 *
 * En pnpm dev la base es "/" y la ruta queda en la raíz.
 * Si se compila con QROMA_BASE (por ejemplo "/qroma-studio" en GitHub Pages),
 * el archivo se pide bajo esa subruta.
 *
 * Astro a veces entrega la base sin barra final. Si solo pegamos
 * el nombre, "/diseno" + "qroma.svg" queda "/disenoqroma.svg".
 * Por eso normalizamos a una sola barra en medio.
 */
export function publicUrl(path: string): string {
  // En pruebas unitarias con Node sin Vite, import.meta.env no existe; usamos "/" como base.
  const base = import.meta.env?.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return prefix + path.replace(/^\//, "");
}
