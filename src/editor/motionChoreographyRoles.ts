import { hasCountableNumber } from "./motionCountUp";
import { acceptsCountUp, acceptsDataReveal, motionStepLimits } from "./motionRules";
import type { LayerData } from "./model";

/**
 * Clasificadores de roles visuales y calculador de pasos de lectura para la coreografía automática (`choreograph`).
 *
 * Mantiene la lógica de detección de KPIs, barras de progreso de marco, encabezados/pies,
 * garabatos frente a logos y escalonamiento anti-`MOTION_NO_STAGGER` en un módulo puro y fácil
 * de probar, compartido por el Inspector del navegador, las recetas, BYOK y el MCP.
 */

// Contadores de página tipo "01 / 12" o "3/7".
const pageCounterPattern = /^\d{1,2}\s*\/\s*\d{1,2}$/;

// Años aislados o rangos históricos tipo "1760–2030", "1800-2020" o "2025→2030".
const yearRangePattern = /^(?:1\d{3}|20\d{2})(?:\s*[–—\-→]\s*(?:1\d{3}|20\d{2}))?$/;

// Ordinales de capítulo o lista tipo "1.ª OLA", "2.º" o "3rd" (sin depender de `\b` sobre Unicode `ª`/`º`).
const ordinalPrefixPattern = /^\d{1,2}\.?\s*(?:ª|º|er|do|to|st|nd|rd|th)(?=$|[\s·.,;:\-])/i;

// Numeradores puros de tarjeta o paso de 1 a 2 dígitos sin unidad ni prefijo ("01", "05", "1.").
const bareCardNumberPattern = /^0?\d{1,2}[.)]?$/;

/**
 * Determina si una capa `text` o `badge` contiene una cifra KPI corta apta para `countUp`.
 * Excluye contadores de página, años/rangos históricos, ordinales y numeradores puros de tarjeta
 * para que solo las métricas reales (`60 %`, `450×`, `260 años`, `$400 M`, `×2`) cuenten desde cero.
 */
export function looksLikeKpiNumber(layer: LayerData): boolean {
  if (!acceptsCountUp(layer)) return false;
  const trimmed = layer.text.trim();
  if (!trimmed || trimmed.length > 44) return false;
  if (!hasCountableNumber(trimmed)) return false;
  if (pageCounterPattern.test(trimmed)) return false;
  if (yearRangePattern.test(trimmed)) return false;
  if (ordinalPrefixPattern.test(trimmed)) return false;
  if (bareCardNumberPattern.test(trimmed)) return false;
  return layer.fontSize >= 26 || layer.kind === "badge";
}

/**
 * Detecta barras de progreso horizontales que actúan como marco de navegación de la lámina
 * (por ejemplo la barra al pie de una presentación), para revelarlas desde el paso 0.
 */
export function isFrameProgressBar(layer: LayerData, canvasWidth: number): boolean {
  return (
    layer.kind === "graphic" &&
    layer.style === "progressBar" &&
    layer.width >= canvasWidth * 0.45 &&
    layer.height <= 36
  );
}

/**
 * Identifica textos discretos de marco (encabezados pequeños, notas al pie de fuentes o
 * contadores de lámina `01 / 12`) que lucen mejor con un fundido limpio (`fade`) sin salto vertical.
 */
export function isChromeText(layer: LayerData, canvasHeight: number): boolean {
  if (layer.kind !== "text") return false;
  const trimmed = layer.text.trim();
  if (pageCounterPattern.test(trimmed)) return true;
  if (layer.fontSize > 16) return false;
  const topBand = Math.max(96, canvasHeight * 0.09);
  const bottomBand = canvasHeight * 0.86;
  return layer.y <= topBand || layer.y >= bottomBand;
}

/**
 * Distingue recortes ilustrativos o garabatos (`photo` en modo `contain`) de logos de marca (`logo`)
 * para poder darles un movimiento vivo sutil (`float`) sin mover nunca la identidad corporativa.
 */
export function isDecorativeCutout(layer: LayerData): boolean {
  return layer.kind === "photo" && layer.fit === "contain" && !layer.clipTo;
}

/** Detecta si la caja de `inner` cae mayoritariamente dentro de la tarjeta contenedor `outer`. */
export function isInsideCard(inner: LayerData, outer: LayerData): boolean {
  if (inner.id === outer.id) return false;
  if (outer.kind !== "graphic" || outer.style !== "plain") return false;
  const cx = inner.x + inner.width / 2;
  const cy = inner.y + inner.height / 2;
  return (
    cx >= outer.x - 8 &&
    cx <= outer.x + outer.width + 8 &&
    cy >= outer.y - 8 &&
    cy <= outer.y + outer.height + 8
  );
}

/**
 * Ordena las capas por flujo natural de lectura (bandas verticales de 72 px y luego izquierda → derecha)
 * para asignar pasos `step` coherentes con lo que el ojo recorre primero.
 */
export function sortByReadingOrder(layers: readonly LayerData[]): LayerData[] {
  return [...layers].sort((a, b) => {
    const bandA = Math.floor(a.y / 72);
    const bandB = Math.floor(b.y / 72);
    if (bandA !== bandB) return bandA - bandB;
    if (Math.abs(a.x - b.x) > 12) return a.x - b.x;
    return a.y - b.y;
  });
}

/**
 * Asigna un paso `step` (`0..20`) a cada capa en orden de lectura:
 * - Las barras de progreso de marco entran siempre en `step: 0`.
 * - Las capas que viven dentro de una tarjeta heredan su paso (`+1` para gráficas/tablas internas).
 * - Los conectores siguen el paso del bloque conectado (`fromId`/`toId`) para dibujarse en secuencia.
 * - Nunca deja más de 2 capas en `step: 0`, evitando que `qroma_medir` emita `MOTION_NO_STAGGER`.
 */
export function assignReadingSteps(
  ordered: readonly LayerData[],
  canvasWidth = 1080,
  canvasHeight = 1080,
): Map<string, number> {
  const steps = new Map<string, number>();
  const cards = ordered.filter(
    (l) => l.kind === "graphic" && l.style === "plain" && l.width >= 160 && l.height >= 80,
  );
  // Reserva primero el paso 0 para barras de progreso de marco (p. ej. avance de presentación).
  const frameBars = ordered.filter((l) => isFrameProgressBar(l, canvasWidth));
  for (const bar of frameBars) {
    steps.set(bar.id, 0);
  }

  let nextStep = 0;
  let lastBandY = -Infinity;
  const deferredConnectors: LayerData[] = [];

  for (const item of ordered) {
    if (steps.has(item.id)) continue;
    // Pospone conectores al final de la pasada para alinearlos con los bloques que unen.
    if (item.kind === "graphic" && item.style === "connector") {
      deferredConnectors.push(item);
      continue;
    }

    // Si esta capa vive dentro de una tarjeta ya asignada, hereda su paso (o +1 si es gráfica con dataReveal).
    const hostCard = cards.find((card) => isInsideCard(item, card));
    if (hostCard && steps.has(hostCard.id)) {
      const hostStep = steps.get(hostCard.id)!;
      const offset = acceptsDataReveal(item) ? 1 : 0;
      steps.set(item.id, Math.min(motionStepLimits.max, hostStep + offset));
      continue;
    }

    // Si comparte banda vertical muy cercana con la capa anterior y no es pie de página, comparte paso.
    const sameBand = Math.abs(item.y - lastBandY) <= 44 && !isChromeText(item, canvasHeight);
    const assigned = steps.size === frameBars.length ? 0 : sameBand ? Math.max(0, nextStep - 1) : nextStep;
    const clamped = Math.min(motionStepLimits.max, assigned);
    steps.set(item.id, clamped);
    if (!sameBand || steps.size === frameBars.length + 1) {
      nextStep = Math.min(motionStepLimits.max, clamped + 1);
      lastBandY = item.y;
    }
  }

  // Ubica cada conector en el paso del bloque destino (`end.layerId`) o del origen (`start.layerId`) + 1, nunca suelto en paso 0.
  for (const conn of deferredConnectors) {
    const toLayerId = conn.connector?.end?.layerId;
    const fromLayerId = conn.connector?.start?.layerId;
    const toStep = toLayerId ? steps.get(toLayerId) : undefined;
    const fromStep = fromLayerId ? steps.get(fromLayerId) : undefined;
    const targetStep = toStep ?? (fromStep !== undefined ? fromStep + 1 : Math.max(1, nextStep));
    steps.set(conn.id, Math.min(motionStepLimits.max, Math.max(1, targetStep)));
  }

  // Garantiza como máximo 2 capas simultáneas en el paso 0 para cumplir siempre sin `MOTION_NO_STAGGER`.
  const zeroPriority = [
    ...frameBars,
    ...ordered.filter((l) => !frameBars.includes(l) && steps.get(l.id) === 0),
  ];
  if (zeroPriority.length > 2) {
    for (let i = 2; i < zeroPriority.length; i += 1) {
      steps.set(zeroPriority[i]!.id, 1);
    }
  }

  return steps;
}
