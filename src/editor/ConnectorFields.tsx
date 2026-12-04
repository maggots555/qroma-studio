import {
  connectorBendLimits, connectorCaps, connectorEndpointPatch, connectorPoints, connectorRoutes,
  connectorSettings, connectorThickness, isConnectorTarget,
  type ConnectorEnd, type ConnectorPoint,
} from "./connectors";
import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { NumberField } from "./NumberField";
import "./ConnectorFields.css";

// Las etiquetas nombran los remates y trazados que el lienzo y el MCP guardan en el documento v1.
const capLabels = { none: "Sin remate", dot: "Punto", arrow: "Flecha" };
const routeLabels = { straight: "Recto", elbow: "Codo 90°", chamfer: "Codo 45°" };
const endLabels = { start: "Inicio", end: "Final" };

/** Da acceso por teclado a los dos extremos y a la apariencia del conector. */
export function ConnectorFields({ item, layers, change }: {
  item: LayerData;
  layers: readonly LayerData[];
  change: (patch: Partial<LayerData>) => void;
}) {
  const targets = layers.filter(isConnectorTarget);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const points = connectorPoints(item, byId);
  const settings = connectorSettings(item);

  /** Escribe un extremo libre en píxeles o fijo en proporciones de su capa. */
  function setPoint(end: ConnectorEnd, point: ConnectorPoint, target?: LayerData) {
    change(connectorEndpointPatch(item, end, point, target));
  }

  return <>
    <label>
      Trazado del conector
      <select value={settings.route} onChange={(event) => {
        const chosen = connectorRoutes.find((value) => value === event.target.value);
        if (chosen) change({ connector: { route: chosen } });
      }}>
        {connectorRoutes.map((value) => <option key={value} value={value}>{routeLabels[value]}</option>)}
      </select>
    </label>
    {settings.route !== "straight" && (
      <DesignRange
        label="Posición del quiebre"
        value={Math.round(settings.bend * 100)}
        min={Math.round(connectorBendLimits.min * 100)}
        max={Math.round(connectorBendLimits.max * 100)}
        unit=" %"
        onChange={(percent) => change({ connector: { bend: percent / 100 } })}
      />
    )}
    <NumberField label="Grosor del conector (px)" value={settings.thickness} {...connectorThickness}
      onChange={(thickness) => change({ connector: { thickness } })} />
    {(["start", "end"] as const).map((end) => {
      const label = endLabels[end];
      const reference = byId.get(settings[end].layerId ?? "");
      const point = reference ? settings[end] : points[end];
      const cap = end === "start" ? "startCap" : "endCap";
      return <div key={end} className="connector-end" role="group" aria-label={label + " del conector"}>
        <label>
          {label} del conector
          <select value={reference?.id ?? ""} onChange={(event) => {
            const target = byId.get(event.target.value);
            // Una fijación nueva empieza en el centro de la capa. Al liberar, conserva los píxeles actuales.
            setPoint(end, target ? { x: 0.5, y: 0.5 } : points[end], target);
          }}>
            <option value="">Libre en el lienzo</option>
            {targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
          </select>
        </label>
        <div className="fields">
          {(["x", "y"] as const).map((axis) => (
            <NumberField key={axis} label={`${label} ${axis.toUpperCase()} (${reference ? "0–1" : "px"})`}
              value={point[axis]} min={reference ? 0 : -1e9} max={reference ? 1 : 1e9}
              onChange={(value) => setPoint(end, { ...point, [axis]: value }, reference)} />
          ))}
        </div>
        <label>
          Remate de {end === "start" ? "inicio" : "final"}
          <select value={settings[cap]} onChange={(event) => {
            const chosen = connectorCaps.find((value) => value === event.target.value);
            if (chosen) change({ connector: { [cap]: chosen } });
          }}>
            {connectorCaps.map((value) => <option key={value} value={value}>{capLabels[value]}</option>)}
          </select>
        </label>
      </div>;
    })}
    <p className="anchor-note">Arrastra un extremo sobre una capa para fijarlo. Usa Alt para dejarlo libre.
      En una capa, 0 es el borde izquierdo o superior y 1 el derecho o inferior.</p>
  </>;
}
