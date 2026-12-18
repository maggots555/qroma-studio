import {
  buildConnectorObstacles,
  connectorMaxRewardedClearancePx,
  evaluateConnectorPath,
  isInteriorEndpoint,
  type ConnectorPathEvaluation,
  type MeasuredConnectorLayer,
} from "./connectorGeometryCheck";
import { connectorSettings, isConnector, type ConnectorEnd, type ConnectorPoint } from "./connectors";
import type { LayerData, TemplateDocument } from "./model";

export type { MeasuredConnectorLayer };

/**
 * Motor puro para auditar cruces en conectores (`CONNECTOR_CROSSING`), optimizar sus puertos
 * de anclaje con mayor despeje libre (`optimizeConnectorPorts`) y planear el control del Inspector.
 */

// Mejora mínima en píxeles de despeje para ofrecer optimización en el Inspector cuando no hay cruces.
const minInspectorClearanceGainPx = 8;
// Fracciones candidatas a lo largo de cada borde de una capa conectada (incluye centro y desplazados).
const candidateEdgeFractions = [0.5, 0.35, 0.65, 0.2, 0.8] as const;
const candidateSides = ["top", "right", "bottom", "left"] as const;
type EdgeSide = (typeof candidateSides)[number];

/** Puerto sugerido para un extremo del conector tras optimizar despeje. */
export type SuggestedConnectorPort = {
  x: number;
  y: number;
  side: EdgeSide | "inside" | "free";
};

/** Aviso informativo cuando la trayectoria de un conector cruza otra capa o recorta su propia caja de anclaje. */
export type ConnectorCrossingWarning = {
  layer: string;
  index: number;
  code: "CONNECTOR_CROSSING";
  severity: "info";
  crossed: string;
  crossedIndex: number;
  relation: "obstacle" | "endpoint";
  penetrationPx: number;
  suggested?: {
    start: SuggestedConnectorPort;
    end: SuggestedConnectorPort;
    clearancePx: number;
  };
};

/** Resultado de optimizar los puertos de un conector contra las cajas vecinas. */
export type ConnectorOptimizationResult = {
  patch: Partial<LayerData>;
  start: SuggestedConnectorPort;
  end: SuggestedConnectorPort;
  clearancePx: number;
  crossings: number;
  improved: boolean;
};

/** Plan de estado para el aviso y botón «Buscar ruta con más aire» en `ConnectorFields` (probado en `planes.test.ts`). */
export type ConnectorClearancePlan = {
  visible: boolean;
  crossing: ConnectorCrossingWarning | null;
  canOptimize: boolean;
  suggestedPatch: Partial<LayerData> | null;
  summary: string | null;
};

/** Redondea una medida en píxeles a una décima para informes limpios. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Convierte un borde y una fracción (0 a 1) a coordenadas proporcionales del extremo en la capa. */
function portCoords(side: EdgeSide, frac: number): ConnectorPoint {
  if (side === "top") return { x: frac, y: 0 };
  if (side === "bottom") return { x: frac, y: 1 };
  if (side === "left") return { x: 0, y: frac };
  return { x: 1, y: frac };
}

/** Deduce el nombre de borde más cercano a una coordenada proporcional `(x, y)` de un extremo conectado. */
function sideOfFraction(point: ConnectorPoint): EdgeSide {
  if (point.y <= 0.01) return "top";
  if (point.y >= 0.99) return "bottom";
  if (point.x <= 0.01) return "left";
  if (point.x >= 0.99) return "right";
  const min = Math.min(point.y, 1 - point.y, point.x, 1 - point.x);
  if (min === point.y) return "top";
  if (min === 1 - point.y) return "bottom";
  return min === point.x ? "left" : "right";
}

/** Construye la lista de puertos candidatos (borde + fracción) para un extremo conectado a una capa. */
function candidatePortsForEnd(
  endpoint: ReturnType<typeof connectorSettings>["start"],
  optimize: boolean,
): Array<{ x: number; y: number; side: EdgeSide | "inside" | "free"; edgeBias: number }> {
  if (!endpoint.layerId || !optimize || isInteriorEndpoint(endpoint)) {
    return [{
      x: endpoint.x,
      y: endpoint.y,
      side: !endpoint.layerId ? "free" : isInteriorEndpoint(endpoint) ? "inside" : sideOfFraction(endpoint),
      edgeBias: 0,
    }];
  }
  const ports: Array<{ x: number; y: number; side: EdgeSide; edgeBias: number }> = [];
  for (const side of candidateSides) {
    for (const frac of candidateEdgeFractions) {
      // Prefiere ligeramente el centro del borde (0.5) ante empates exactos de despeje y longitud.
      const edgeBias = frac === 0.5 ? 0 : Math.abs(frac - 0.5) <= 0.16 ? 8 : 16;
      ports.push({ ...portCoords(side, frac), side, edgeBias });
    }
  }
  return ports;
}

/** Compara dos evaluaciones candidatas por orden lexicográfico: menos cruces > menor penetración > más despeje > menor longitud. */
function isBetterCandidate(
  a: { eval: ConnectorPathEvaluation; edgeBias: number },
  b: { eval: ConnectorPathEvaluation; edgeBias: number },
): boolean {
  if (a.eval.crossings.length !== b.eval.crossings.length) {
    return a.eval.crossings.length < b.eval.crossings.length;
  }
  if (Math.abs(a.eval.totalPenetration - b.eval.totalPenetration) > 0.5) {
    return a.eval.totalPenetration < b.eval.totalPenetration;
  }
  const clearA = Math.min(connectorMaxRewardedClearancePx, a.eval.minClearancePx);
  const clearB = Math.min(connectorMaxRewardedClearancePx, b.eval.minClearancePx);
  if (Math.abs(clearA - clearB) > 1.5) {
    return clearA > clearB;
  }
  return (a.eval.length + a.edgeBias) < (b.eval.length + b.edgeBias);
}

/**
 * Busca de forma determinista los puertos de anclaje (`x`, `y` en 0..1 sobre los bordes de las capas conectadas)
 * que evitan cruces contra obstáculos y maximizan el aire libre del conector sin alterar el esquema del documento v1.
 */
export function optimizeConnectorPorts(
  connector: LayerData,
  layers: readonly LayerData[],
  options: {
    canvasWidth?: number;
    canvasHeight?: number;
    measuredById?: ReadonlyMap<string, MeasuredConnectorLayer>;
    /** Si se indica un extremo, intenta optimizar solo ese extremo primero y solo ajusta ambos si siguen habiendo cruces. */
    preferredEnd?: ConnectorEnd;
  } = {},
): ConnectorOptimizationResult | null {
  if (!isConnector(connector)) return null;
  const settings = connectorSettings(connector);
  // Solo se reubican extremos conectados a bordes; los pines interiores (llamadas/callouts) conservan su punto exacto.
  const canOptStart = Boolean(settings.start.layerId && !isInteriorEndpoint(settings.start));
  const canOptEnd = Boolean(settings.end.layerId && !isInteriorEndpoint(settings.end));
  if (!canOptStart && !canOptEnd) return null;

  const bg = layers.find((entry) => entry.kind === "background");
  const canvasWidth = options.canvasWidth ?? bg?.width ?? 1080;
  const canvasHeight = options.canvasHeight ?? bg?.height ?? 1080;
  const frames = new Map(layers.map((entry) => [entry.id, entry]));
  const obstacles = buildConnectorObstacles(connector, layers, canvasWidth, canvasHeight, options.measuredById);
  const currentEval = evaluateConnectorPath(connector, frames, obstacles);

  const search = (optStart: boolean, optEnd: boolean) => {
    const startCandidates = candidatePortsForEnd(settings.start, optStart);
    const endCandidates = candidatePortsForEnd(settings.end, optEnd);
    let best: {
      start: SuggestedConnectorPort;
      end: SuggestedConnectorPort;
      eval: ConnectorPathEvaluation;
      edgeBias: number;
      patch: Partial<LayerData>;
    } | null = null;

    for (const s of startCandidates) {
      for (const e of endCandidates) {
        const nextStart = optStart && settings.start.layerId
          ? {
            x: s.x,
            y: s.y,
            layerId: settings.start.layerId,
            ...(settings.start.gap !== undefined && { gap: settings.start.gap }),
          }
          : settings.start;
        const nextEnd = optEnd && settings.end.layerId
          ? {
            x: e.x,
            y: e.y,
            layerId: settings.end.layerId,
            ...(settings.end.gap !== undefined && { gap: settings.end.gap }),
          }
          : settings.end;
        const candidate: LayerData = {
          ...connector,
          connector: { ...connector.connector, start: nextStart, end: nextEnd },
        };
        const ev = evaluateConnectorPath(candidate, frames, obstacles);
        const entry = {
          start: { x: s.x, y: s.y, side: s.side },
          end: { x: e.x, y: e.y, side: e.side },
          eval: ev,
          edgeBias: s.edgeBias + e.edgeBias,
          patch: { connector: { ...connector.connector, start: nextStart, end: nextEnd } },
        };
        if (!best || isBetterCandidate(entry, best)) best = entry;
      }
    }
    return best;
  };

  let chosen: ReturnType<typeof search> = null;
  if (options.preferredEnd === "start" && canOptStart && canOptEnd && !settings.end.auto) {
    const single = search(true, false);
    chosen = single && single.eval.crossings.length === 0 ? single : search(true, true);
  } else if (options.preferredEnd === "end" && canOptStart && canOptEnd && !settings.start.auto) {
    const single = search(false, true);
    chosen = single && single.eval.crossings.length === 0 ? single : search(true, true);
  } else {
    chosen = search(canOptStart, canOptEnd);
  }
  if (!chosen) return null;

  const improved = isBetterCandidate(
    { eval: chosen.eval, edgeBias: 0 },
    { eval: currentEval, edgeBias: 0 },
  ) && (
    chosen.eval.crossings.length < currentEval.crossings.length ||
    chosen.eval.totalPenetration < currentEval.totalPenetration - 1 ||
    chosen.eval.minClearancePx > currentEval.minClearancePx + 1.5
  );

  return {
    patch: chosen.patch,
    start: chosen.start,
    end: chosen.end,
    clearancePx: round1(chosen.eval.minClearancePx),
    crossings: chosen.eval.crossings.length,
    improved,
  };
}

/**
 * Audita todos los conectores visibles del documento y emite avisos informativos `CONNECTOR_CROSSING`
 * cuando una trayectoria atraviesa una capa intermedia (`obstacle`) o recorta su propia caja origen/destino
 * (`endpoint`), adjuntando puertos alternativos sugeridos si existe una ruta más limpia.
 */
export function connectorCrossingWarnings(
  doc: Pick<TemplateDocument, "width" | "height" | "layers">,
  measuredLayers: readonly MeasuredConnectorLayer[],
): ConnectorCrossingWarning[] {
  const frames = new Map(doc.layers.map((entry) => [entry.id, entry]));
  const measuredById = new Map<string, MeasuredConnectorLayer>();
  for (const snap of measuredLayers) {
    const item = doc.layers[snap.index];
    if (item) measuredById.set(item.id, snap);
  }

  const warnings: ConnectorCrossingWarning[] = [];
  for (const snap of measuredLayers) {
    const item = doc.layers[snap.index];
    if (!item || !item.visible || item.opacity === 0 || !isConnector(item)) continue;
    const obstacles = buildConnectorObstacles(item, doc.layers, doc.width, doc.height, measuredById);
    const evaluation = evaluateConnectorPath(item, frames, obstacles);
    if (!evaluation.crossings.length) continue;

    // Calcula una única vez la ruta sugerida si el conector está fijado al menos a una capa.
    const optimized = optimizeConnectorPorts(item, doc.layers, {
      canvasWidth: doc.width,
      canvasHeight: doc.height,
      measuredById,
    });
    const suggested = optimized?.improved
      ? { start: optimized.start, end: optimized.end, clearancePx: optimized.clearancePx }
      : undefined;

    // Prioriza obstáculos ajenos antes que roces contra los extremos propios, ordenando de mayor a menor penetración.
    const sortedCrossings = [...evaluation.crossings].sort((a, b) => {
      if (a.obstacle.relation !== b.obstacle.relation) {
        return a.obstacle.relation === "obstacle" ? -1 : 1;
      }
      return b.penetrationPx - a.penetrationPx;
    });

    for (const { obstacle, penetrationPx } of sortedCrossings) {
      warnings.push({
        layer: item.name,
        index: snap.index,
        code: "CONNECTOR_CROSSING",
        severity: "info",
        crossed: obstacle.name,
        crossedIndex: obstacle.index,
        relation: obstacle.relation,
        penetrationPx: round1(penetrationPx),
        ...(suggested && { suggested }),
      });
    }
  }
  return warnings;
}

/**
 * Construye el plan de estado para el aviso y botón «Buscar ruta con más aire» en `ConnectorFields`.
 * Solo se muestra cuando el conector tiene al menos un extremo fijado a una capa y hay un cruce
 * o una ruta claramente más holgada.
 */
export function planConnectorClearance(
  item: LayerData,
  layers: readonly LayerData[],
): ConnectorClearancePlan {
  if (!isConnector(item)) {
    return { visible: false, crossing: null, canOptimize: false, suggestedPatch: null, summary: null };
  }
  const settings = connectorSettings(item);
  if (!settings.start.layerId && !settings.end.layerId) {
    return { visible: false, crossing: null, canOptimize: false, suggestedPatch: null, summary: null };
  }
  const bg = layers.find((entry) => entry.kind === "background");
  const canvasWidth = bg?.width ?? 1080;
  const canvasHeight = bg?.height ?? 1080;
  const frames = new Map(layers.map((entry) => [entry.id, entry]));
  const obstacles = buildConnectorObstacles(item, layers, canvasWidth, canvasHeight);
  const current = evaluateConnectorPath(item, frames, obstacles);
  const optimized = optimizeConnectorPorts(item, layers, { canvasWidth, canvasHeight });

  const itemIndex = layers.findIndex((entry) => entry.id === item.id);
  // Prioriza cruces con obstáculos ajenos sobre roces contra el propio extremo, y entre iguales el de mayor penetración.
  const firstCrossing = [...current.crossings].sort((a, b) => {
    if (a.obstacle.relation !== b.obstacle.relation) {
      return a.obstacle.relation === "obstacle" ? -1 : 1;
    }
    return b.penetrationPx - a.penetrationPx;
  })[0];
  const crossing: ConnectorCrossingWarning | null = firstCrossing
    ? {
      layer: item.name,
      index: Math.max(0, itemIndex),
      code: "CONNECTOR_CROSSING",
      severity: "info",
      crossed: firstCrossing.obstacle.name,
      crossedIndex: firstCrossing.obstacle.index,
      relation: firstCrossing.obstacle.relation,
      penetrationPx: round1(firstCrossing.penetrationPx),
      ...(optimized?.improved && {
        suggested: { start: optimized.start, end: optimized.end, clearancePx: optimized.clearancePx },
      }),
    }
    : null;

  const gainsClearance = Boolean(
    optimized?.improved && (
      crossing ||
      (current.minClearancePx < 12 && optimized.clearancePx >= current.minClearancePx + minInspectorClearanceGainPx)
    ),
  );
  const canOptimize = !item.locked && gainsClearance;
  const visible = Boolean(crossing || canOptimize);
  const summary = crossing
    ? (crossing.relation === "endpoint"
      ? `El trazo roza el borde de «${crossing.crossed}» (${crossing.penetrationPx} px).`
      : `El conector cruza «${crossing.crossed}» (${crossing.penetrationPx} px).`)
    : canOptimize && optimized
      ? `Hay una ruta más limpia entre los bordes conectados (${optimized.clearancePx} px de aire).`
      : null;

  return {
    visible,
    crossing,
    canOptimize,
    suggestedPatch: canOptimize && optimized ? optimized.patch : null,
    summary,
  };
}
