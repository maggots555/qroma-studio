/**
 * Modos de entrega de una serie animada (`"single"`, `"perSlide"` o `"both"`).
 *
 * Módulo auto-contenido sin imports relativos para poder importarse directamente tanto desde
 * el navegador (Vite) como desde los scripts Node de CLI y MCP (`scripts/qroma-motion-series.mjs`)
 * sin requerir loader de extensiones TypeScript.
 */

/** Modo de entrega al exportar una serie animada: un solo video, clips por lámina o ambos a la vez. */
export type SeriesMotionDeliveryMode = "single" | "perSlide" | "both";

/**
 * Normaliza `porLamina` / `perSlide` aceptando booleanos retrocompatibles (`false` -> `"single"`,
 * `true` -> `"perSlide"`) o palabras clave (`"ambos"` / `"both"` -> `"both"`).
 * Rechaza valores desconocidos con un mensaje claro para CLI, MCP y navegador.
 */
export function resolveSeriesMotionDelivery(value: unknown): SeriesMotionDeliveryMode {
  if (value === undefined || value === null || value === false) return "single";
  if (value === true) return "perSlide";
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (
      normalized === "single"
      || normalized === "video"
      || normalized === "unico"
      || normalized === "único"
      || normalized === "false"
    ) {
      return "single";
    }
    if (
      normalized === "perslide"
      || normalized === "per-slide"
      || normalized === "clips"
      || normalized === "lamina"
      || normalized === "lámina"
      || normalized === "porlamina"
      || normalized === "true"
    ) {
      return "perSlide";
    }
    if (normalized === "both" || normalized === "ambos") {
      return "both";
    }
  }
  throw Error(`Modo porLamina inválido (${String(value)}). Usa false, true o "ambos".`);
}
