import { isConnector } from "./connectors";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Auditoría pura sin DOM que avisa (`CONNECTOR_LABEL_TIGHT`, severidad `info`) cuando la pastilla
 * de etiqueta integrada de un conector toca o se encima sobre las tarjetas que une u otra capa visible.
 */

/** Referencia mínima de una capa ya medida (compartida con `agentMeasurement.ts`). */
export type MeasuredLabelHost = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  connector?: {
    label?: { text: string; bounds: Bounds };
  };
};

/** Aviso informativo cuando una pastilla de etiqueta de conector queda apretada o traslapada. */
export type ConnectorLabelTightWarning = {
  layer: string;
  index: number;
  code: "CONNECTOR_LABEL_TIGHT";
  severity: "info";
  target: string;
  targetIndex: number;
  relation: "endpoint" | "obstacle";
  overlapPx: number;
  hint: string;
};

/** Calcula la profundidad mínima de solape entre dos cajas axis-aligned; devuelve 0 si no se traslapan. */
function boxOverlapDepth(a: Bounds, b: Bounds): number {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (ox <= 0.5 || oy <= 0.5) return 0;
  return Math.round(Math.min(ox, oy) * 10) / 10;
}

/** Excluye tramas atmosféricas, fondos y líneas de ruido que no estorban la lectura de la pastilla opaca. */
function shouldCheckAgainstLayer(item: LayerData): boolean {
  if (!item.visible || item.opacity <= 0.15) return false;
  if (item.kind === "background" || isConnector(item)) return false;
  if (item.kind === "graphic" && (
    item.style.startsWith("pat")
    || item.style.startsWith("tech")
    || item.style === "speedLines"
    || item.style === "spotlight"
  )) return false;
  return true;
}

/**
 * Revisa cada conector visible con etiqueta y reporta cualquier traslape relevante contra
 * sus capas de extremo (`endpoint`) u otras capas vecinas (`obstacle`).
 */
export function connectorLabelTightWarnings(
  doc: TemplateDocument,
  measured: readonly MeasuredLabelHost[],
): ConnectorLabelTightWarning[] {
  const warnings: ConnectorLabelTightWarning[] = [];
  const byId = new Map(doc.layers.map((item, idx) => [item.id, idx]));

  for (const entry of measured) {
    const label = entry.connector?.label;
    if (!label) continue;
    const item = doc.layers[entry.index];
    if (!item || !isConnector(item)) continue;

    const endpointIndices = new Set<number>();
    const startIdx = item.connector?.start?.layerId ? byId.get(item.connector.start.layerId) : undefined;
    const endIdx = item.connector?.end?.layerId ? byId.get(item.connector.end.layerId) : undefined;
    if (startIdx !== undefined) endpointIndices.add(startIdx);
    if (endIdx !== undefined) endpointIndices.add(endIdx);

    for (const candidate of measured) {
      if (candidate.index === entry.index) continue;
      const targetItem = doc.layers[candidate.index];
      if (!targetItem || !shouldCheckAgainstLayer(targetItem)) continue;

      const isEndpoint = endpointIndices.has(candidate.index);
      // Ignora contenedores gigantes de fondo (como un panel que envuelve todo el diagrama) salvo si es extremo.
      const coversEntireLabel = candidate.bounds.x <= label.bounds.x - 16
        && candidate.bounds.y <= label.bounds.y - 16
        && candidate.bounds.x + candidate.bounds.width >= label.bounds.x + label.bounds.width + 16
        && candidate.bounds.y + candidate.bounds.height >= label.bounds.y + label.bounds.height + 16;
      if (!isEndpoint && coversEntireLabel) continue;

      const overlapPx = boxOverlapDepth(label.bounds, candidate.bounds);
      if (overlapPx <= 0) continue;

      warnings.push({
        layer: entry.name,
        index: entry.index,
        code: "CONNECTOR_LABEL_TIGHT",
        severity: "info",
        target: candidate.name,
        targetIndex: candidate.index,
        relation: isEndpoint ? "endpoint" : "obstacle",
        overlapPx,
        hint: isEndpoint
          ? `La etiqueta "${label.text}" invade "${candidate.name}" (${overlapPx} px). Acorta el texto, baja fontSize o aumenta la separación.`
          : `La etiqueta "${label.text}" se cruza con "${candidate.name}" (${overlapPx} px). Ajusta route/bend o reubica la etiqueta.`,
      });
    }
  }
  return warnings;
}
