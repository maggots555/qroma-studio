import { z } from "zod";
import { optimizeConnectorPorts } from "./connectorClearance";
import { isInteriorEndpoint } from "./connectorGeometryCheck";
import {
  autoEdgeFraction, connectorEndpointPatch, connectorFraction, connectorGapLimits, connectorLocalPoint,
  connectorTargetAt, isConnectorTarget, type ConnectorEnd, type ConnectorPoint,
} from "./connectors";
import type { LayerData } from "./model";

export { autoEdgeFraction, isInteriorEndpoint };

type Frame = Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">;
type EndpointLike = { x: number; y: number; layerId?: string; auto?: boolean; gap?: number };

/** Puertos de anclaje que admite un extremo conectado a una capa (`auto` sigue dinámicamente el borde orientado al otro extremo). */
export const connectorSides = ["auto", "top", "right", "bottom", "left", "center"] as const;
export type ConnectorSide = (typeof connectorSides)[number];
export type ConnectorPortSide = Exclude<ConnectorSide, "auto">;
export type ConnectorMagnetSide = Exclude<ConnectorSide, "center">;

/** Coordenadas proporcionales (0 a 1) de los cinco puertos fijos de cualquier capa. */
export const connectorPortFractions: Record<ConnectorPortSide, ConnectorPoint> = {
  top: { x: 0.5, y: 0 },
  right: { x: 1, y: 0.5 },
  bottom: { x: 0.5, y: 1 },
  left: { x: 0, y: 0.5 },
  center: { x: 0.5, y: 0.5 },
};

export type ConnectorTargetPort = {
  side: ConnectorMagnetSide;
  fraction: ConnectorPoint;
  point: ConnectorPoint;
};

export type ConnectorSnap = {
  target: LayerData;
  ports: ConnectorTargetPort[];
  snapped: ConnectorTargetPort | null;
  fraction: ConnectorPoint;
  auto: boolean;
  previewPoint: ConnectorPoint;
};

/** Lleva un punto local de la capa a píxeles del anuncio aplicando su giro desde la esquina superior izquierda. */
function toCanvas(frame: Frame, local: ConnectorPoint): ConnectorPoint {
  const radians = (frame.rotation % 360) * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: frame.x + local.x * cosine - local.y * sine,
    y: frame.y + local.x * sine + local.y * cosine,
  };
}

/**
 * Identifica qué puerto predefinido representa un extremo conectado:
 * `"auto"`, un borde medio (`top`/`right`/`bottom`/`left`), `"center"`, `"inside"` para un punto
 * interior personalizado (llamada/callout), o `"custom"` si está desplazado a lo largo de un borde.
 */
export function connectorSideOfEndpoint(endpoint: EndpointLike): ConnectorSide | "inside" | "custom" {
  if (endpoint.auto) return "auto";
  for (const side of ["top", "right", "bottom", "left", "center"] as const) {
    const port = connectorPortFractions[side];
    if (Math.abs(endpoint.x - port.x) <= 1e-4 && Math.abs(endpoint.y - port.y) <= 1e-4) return side;
  }
  if (endpoint.x > 0.01 && endpoint.x < 0.99 && endpoint.y > 0.01 && endpoint.y < 0.99) return "inside";
  return "custom";
}

/** Convierte un nombre de puerto (`auto`, `top`, `right`, `bottom`, `left` o `center`) en sus proporciones y bandera `auto`. */
export function connectorPortPatch(side: ConnectorSide): { point: ConnectorPoint; auto: boolean } {
  if (side === "auto") return { point: connectorPortFractions.center, auto: true };
  return { point: connectorPortFractions[side], auto: false };
}

/** Calcula en píxeles del anuncio los cinco imanes de una capa: los cuatro bordes y el centro (`auto`). */
export function connectorTargetPorts(frame: Frame): ConnectorTargetPort[] {
  return (["top", "right", "bottom", "left", "auto"] as const).map((side) => {
    const fraction = side === "auto" ? connectorPortFractions.center : connectorPortFractions[side];
    return {
      side,
      fraction,
      point: toCanvas(frame, { x: fraction.x * frame.width, y: fraction.y * frame.height }),
    };
  });
}

/** Busca la capa visible más cercana si el puntero está justo sobre su borde exterior (halo magnético). */
function nearbyConnectorTarget(layers: readonly LayerData[], point: ConnectorPoint, scale: number) {
  const maxHalo = 14 / Math.max(0.1, scale);
  return layers.findLast((item) => {
    if (!item.visible || !item.opacity || !isConnectorTarget(item)) return false;
    const halo = Math.min(maxHalo, Math.min(item.width, item.height) * 0.2);
    const local = connectorLocalPoint(item, point);
    return local.x >= -halo && local.y >= -halo && local.x <= item.width + halo && local.y <= item.height + halo;
  });
}

/**
 * Calcula el imán activo al arrastrar un extremo del conector sobre el lienzo.
 * Si el puntero se acerca a un borde medio (`top`/`right`/`bottom`/`left`) o al centro (`auto`),
 * lo atrae con precisión; en cualquier otro punto interior conserva la fracción exacta bajo el puntero.
 * Con `free = true` (tecla Alt) desactiva el imán para dejar el extremo libre en el lienzo.
 */
export function connectorMagneticSnap(
  layers: readonly LayerData[],
  point: ConnectorPoint,
  scale: number,
  free = false,
): ConnectorSnap | null {
  if (free) return null;
  const insideTarget = connectorTargetAt(layers, point);
  const target = insideTarget ?? nearbyConnectorTarget(layers, point, scale);
  if (!target) return null;
  const ports = connectorTargetPorts(target);
  // Acota el radio al 22 % del lado menor para no invadir puntos manuales como (0.25, 0.25) en placas chicas.
  const snapRadius = Math.min(16 / Math.max(0.1, scale), Math.min(target.width, target.height) * 0.22);
  let snapped: ConnectorTargetPort | null = null;
  let bestDistance = snapRadius;
  for (const port of ports) {
    const distance = Math.hypot(point.x - port.point.x, point.y - port.point.y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      snapped = port;
    }
  }
  if (snapped) {
    return {
      target,
      ports,
      snapped,
      fraction: snapped.fraction,
      auto: snapped.side === "auto",
      previewPoint: snapped.point,
    };
  }
  // Si el puntero está fuera de la caja (solo en el halo exterior) y no tocó ningún puerto, deja el punto libre.
  if (!insideTarget) return null;
  return {
    target,
    ports,
    snapped: null,
    fraction: connectorFraction(target, point),
    auto: false,
    previewPoint: point,
  };
}

/**
 * Resuelve la operación `connect` de una receta, admitiendo `side` (`auto`, `top`, `right`, `bottom`, `left`, `center`),
 * separación exterior `gap` en píxeles (0 a 200) cuando se fija a una capa, `avoidObstacles: true` para elegir
 * automáticamente los puertos con mayor despeje libre, o coordenadas `x`/`y` explícitas.
 * Si se indica `to` sin `side` ni `x`/`y`, conecta en modo `auto`.
 */
export function resolveConnectChange(
  item: LayerData,
  target: LayerData | undefined,
  change: { end: ConnectorEnd; side?: ConnectorSide; x?: number; y?: number; gap?: number; avoidObstacles?: boolean },
  layers?: readonly LayerData[],
): Partial<LayerData> {
  const { end, side, x, y, gap, avoidObstacles } = change;
  if (target) {
    if (!isConnectorTarget(target)) {
      throw Error("Fija el extremo a una capa que no sea fondo ni conector.");
    }
    let patch: Partial<LayerData>;
    if (side !== undefined) {
      const port = connectorPortPatch(side);
      patch = connectorEndpointPatch(item, end, port.point, target, port.auto, gap);
    } else if (x === undefined && y === undefined) {
      patch = connectorEndpointPatch(item, end, connectorPortFractions.center, target, true, gap);
    } else if (x === undefined || y === undefined || x < 0 || x > 1 || y < 0 || y > 1) {
      throw Error("Fija el extremo a una capa que no sea fondo ni conector y usa x e y de 0 a 1 (o elige side).");
    } else {
      patch = connectorEndpointPatch(item, end, { x, y }, target, false, gap);
    }
    if (avoidObstacles && layers?.length) {
      const updated: LayerData = { ...item, ...patch };
      const optimized = optimizeConnectorPorts(updated, layers, { preferredEnd: end });
      if (optimized) return optimized.patch;
    }
    return patch;
  }
  if (side !== undefined) {
    throw Error("Usa side solo cuando fijas el extremo a una capa con to.");
  }
  if (gap !== undefined) {
    throw Error("Usa gap solo cuando fijas el extremo a una capa con to.");
  }
  if (avoidObstacles) {
    throw Error("Usa avoidObstacles solo cuando fijas el extremo a una capa con to.");
  }
  if (x === undefined || y === undefined) {
    throw Error("Indica x e y en píxeles del anuncio para un extremo libre.");
  }
  return connectorEndpointPatch(item, end, { x, y });
}

/**
 * Construye el esquema Zod de la operación `connect` para recetas, MCP y chat BYOK.
 * Con `to`, fija un extremo del conector usando `side` o proporciones `0..1`, `gap` y `avoidObstacles` opcionales;
 * sin `to`, lo deja libre en coordenadas `x`, `y` en píxeles del anuncio.
 */
export function connectChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("connect"),
    layer: layerRef,
    end: z.enum(["start", "end"]).describe("Extremo del conector que se va a colocar."),
    to: layerRef.optional().describe("Capa que seguirá el extremo. Omite to para dejarlo libre."),
    side: z.enum(connectorSides).optional()
      .describe("Puerto al fijar con to: auto (borde más cercano dinámico), top, right, bottom, left o center."),
    x: z.number().min(-1e9).max(1e9).optional()
      .describe("Posición horizontal. Con to usa 0 a 1 (o omite x/y para usar side/auto). Sin to usa píxeles."),
    y: z.number().min(-1e9).max(1e9).optional()
      .describe("Posición vertical. Con to usa 0 a 1 (o omite x/y para usar side/auto). Sin to usa píxeles."),
    gap: z.number().min(connectorGapLimits.min).max(connectorGapLimits.max).optional()
      .describe("Separación exterior en píxeles respecto al borde de la capa conectada (0 a 200; solo con to)."),
    avoidObstacles: z.boolean().optional()
      .describe("Si es true junto a to, elige automáticamente los puertos de borde con mayor despeje libre sin cruzar cajas vecinas."),
  }).describe("Fija extremo (con to: side/0..1, gap, avoidObstacles; sin to: píxeles).");
}
