import { BrandColorChoices } from "./BrandColorChoices";
import { connectorCornerLimits } from "./connectorCorners";
import { connectorLabelFontLimits, defaultConnectorLabelFontSize } from "./connectorLabel";
import {
  connectorBendLimits, connectorBracketOffsetLimits, connectorCaps, connectorCurveLimits, connectorDashes,
  connectorEndpointPatch, connectorFraction, connectorGapLimits, connectorOutlineLimits, connectorPoints,
  connectorRoutes, connectorSettings, connectorThickness, defaultConnectorOutlineColor, isConnectorTarget,
  type ConnectorDash, type ConnectorEnd, type ConnectorPoint,
} from "./connectors";
import { ConnectorClearanceNotice } from "./ConnectorClearanceNotice";
import {
  connectorPortPatch, connectorSideOfEndpoint, connectorSides, isInteriorEndpoint, type ConnectorSide,
} from "./connectorPorts";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import { NumberField } from "./NumberField";
import "./ConnectorFields.css";

// Las etiquetas nombran los remates, trazados, patrones y puertos que el lienzo y el MCP guardan en el documento v1.
const capLabels = { none: "Sin remate", dot: "Punto", arrow: "Flecha", target: "Mira técnica" };
const routeLabels = { straight: "Recto", elbow: "Codo 90°", chamfer: "Codo 45°", curve: "Curva suave", bracket: "Grapa en U (retorno)" };
const dashLabels: Record<ConnectorDash, string> = { solid: "Continua", dashed: "Guiones", dotted: "Punteada" };
const sideLabels: Record<ConnectorSide, string> = {
  auto: "Automático (borde más cercano)",
  top: "Borde superior",
  right: "Borde derecho",
  bottom: "Borde inferior",
  left: "Borde izquierdo",
  center: "Centro",
};
const interiorSideLabel = "Punto interior (llamada)";
const endLabels = { start: "Inicio", end: "Final" };

/** Da acceso por teclado a los dos extremos, sus puertos de anclaje y la apariencia del conector. */
export function ConnectorFields({ item, layers, change, palette }: {
  item: LayerData;
  layers: readonly LayerData[];
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const targets = layers.filter(isConnectorTarget);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const points = connectorPoints(item, byId);
  const settings = connectorSettings(item);

  /** Escribe un extremo libre en píxeles o fijo en proporciones (manual, borde automático y separación `gap`) de su capa. */
  function setPoint(end: ConnectorEnd, point: ConnectorPoint, target?: LayerData, auto = false, gap?: number) {
    change(connectorEndpointPatch(item, end, point, target, auto, gap));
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
    {settings.route !== "straight" && settings.route !== "bracket" && (
      <DesignRange
        label={settings.route === "curve" ? "Posición de la curva" : "Posición del quiebre"}
        value={Math.round(settings.bend * 100)}
        min={Math.round(connectorBendLimits.min * 100)}
        max={Math.round(connectorBendLimits.max * 100)}
        unit=" %"
        onChange={(percent) => change({ connector: { bend: percent / 100 } })}
      />
    )}
    {settings.route === "bracket" && (
      <DesignRange
        label="Despeje de la grapa"
        value={Math.round(settings.bracketOffset)}
        min={connectorBracketOffsetLimits.min}
        max={connectorBracketOffsetLimits.max}
        step={4}
        unit=" px"
        onChange={(bracketOffset) => change({ connector: { bracketOffset } })}
      />
    )}
    {(settings.route === "elbow" || settings.route === "chamfer" || settings.route === "bracket") && (
      <DesignRange
        label="Suavizado de codo"
        value={Math.round(settings.cornerRadius)}
        min={connectorCornerLimits.min}
        max={connectorCornerLimits.max}
        unit=" px"
        onChange={(cornerRadius) => change({ connector: { cornerRadius } })}
      />
    )}
    {settings.route === "curve" && (
      <DesignRange
        label="Arqueo de la curva"
        value={Math.round(settings.curve * 100)}
        min={Math.round(connectorCurveLimits.min * 100)}
        max={Math.round(connectorCurveLimits.max * 100)}
        step={5}
        unit=" %"
        onChange={(percent) => change({ connector: { curve: percent / 100 } })}
      />
    )}
    <NumberField label="Grosor del conector (px)" value={settings.thickness} {...connectorThickness}
      onChange={(thickness) => change({ connector: { thickness } })} />
    <label>
      Etiqueta del conector
      <input
        type="text"
        aria-label="Etiqueta del conector"
        placeholder="Opcional (ej. JWT + API)"
        maxLength={48}
        value={item.text}
        onChange={(event) => {
          const nextText = event.target.value;
          // Al escribir la primera etiqueta sobre un gráfico recién creado (fontSize 40 por defecto), usa 14 px legibles.
          const shouldInitSize = !item.text.trim() && nextText.trim() && item.fontSize >= 36;
          change({ text: nextText, ...(shouldInitSize ? { fontSize: defaultConnectorLabelFontSize } : {}) });
        }}
      />
    </label>
    {item.text.trim() && (
      <>
        <NumberField
          label="Tamaño de etiqueta (px)"
          value={Math.max(connectorLabelFontLimits.min, Math.min(connectorLabelFontLimits.max, item.fontSize || defaultConnectorLabelFontSize))}
          min={connectorLabelFontLimits.min}
          max={connectorLabelFontLimits.max}
          onChange={(fontSize) => change({ fontSize })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={Boolean(item.design?.trackColor)}
            onChange={(event) => {
              const { trackColor: _drop, ...rest } = item.design ?? {};
              change({
                design: event.target.checked
                  ? { ...rest, trackColor: "#ffffff" }
                  : (Object.keys(rest).length ? rest : undefined),
              });
            }}
          />
          Fondo de pastilla personalizado
        </label>
        {item.design?.trackColor && (
          <>
            <label className="color-line">
              Color de pastilla
              <input
                type="color"
                aria-label="Color de pastilla del conector"
                value={item.design.trackColor}
                onChange={(event) => change({ design: { ...item.design, trackColor: event.target.value } })}
              />
            </label>
            <BrandColorChoices
              value={item.design.trackColor}
              palette={palette}
              onPick={(trackColor) => change({ design: { ...item.design, trackColor } })}
            />
          </>
        )}
      </>
    )}
    <label>
      Estilo de línea
      <select value={settings.dash} onChange={(event) => {
        const chosen = connectorDashes.find((value) => value === event.target.value);
        if (chosen) change({ connector: { dash: chosen } });
      }}>
        {connectorDashes.map((value) => <option key={value} value={value}>{dashLabels[value]}</option>)}
      </select>
    </label>
    <DesignRange
      label="Borde del conector"
      {...connectorOutlineLimits}
      step={0.5}
      value={settings.outlineWidth}
      unit=" px"
      onChange={(outlineWidth) => change({
        connector: {
          outlineWidth,
          ...(outlineWidth > 0 && !item.connector?.outlineColor && { outlineColor: defaultConnectorOutlineColor }),
        },
      })}
    />
    {settings.outlineWidth > 0 && (
      <>
        <label className="color-line">
          Color del borde
          <input
            type="color"
            aria-label="Color del borde del conector"
            value={settings.outlineColor}
            onChange={(event) => change({ connector: { outlineColor: event.target.value } })}
          />
        </label>
        <BrandColorChoices
          value={settings.outlineColor}
          palette={palette}
          onPick={(outlineColor) => change({ connector: { outlineColor } })}
        />
      </>
    )}
    {(["start", "end"] as const).map((end) => {
      const label = endLabels[end];
      const reference = byId.get(settings[end].layerId ?? "");
      // En modo automático muestra la proporción real del borde activo para que el usuario vea dónde engancha.
      const point = reference
        ? (settings[end].auto ? connectorFraction(reference, points[end]) : settings[end])
        : points[end];
      const portMode = reference ? connectorSideOfEndpoint(settings[end]) : null;
      const cap = end === "start" ? "startCap" : "endCap";
      return <div key={end} className="connector-end" role="group" aria-label={label + " del conector"}>
        <label>
          {label} del conector
          <select value={reference?.id ?? ""} onChange={(event) => {
            const target = byId.get(event.target.value);
            // Al conectar desde el inspector, activa borde automático para salir limpio hacia el otro extremo.
            setPoint(end, target ? { x: 0.5, y: 0.5 } : points[end], target, Boolean(target));
          }}>
            <option value="">Libre en el lienzo</option>
            {targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
          </select>
        </label>
        {reference && portMode && (
          <>
            <label>
              Anclaje de {end === "start" ? "inicio" : "final"}
              <select value={portMode} onChange={(event) => {
                if (event.target.value === "inside") {
                  // Activa un punto interior (llamada/callout) conservando las coordenadas interiores si ya las tenía.
                  const nextInterior = isInteriorEndpoint(settings[end])
                    ? { x: settings[end].x, y: settings[end].y }
                    : { x: 0.4, y: 0.4 };
                  setPoint(end, nextInterior, reference, false, 0);
                  return;
                }
                const chosen = connectorSides.find((value) => value === event.target.value);
                if (!chosen) return;
                const port = connectorPortPatch(chosen);
                setPoint(end, port.point, reference, port.auto);
              }}>
                {connectorSides.map((value) => <option key={value} value={value}>{sideLabels[value]}</option>)}
                <option value="inside">{interiorSideLabel}</option>
                {portMode === "custom" && <option value="custom" disabled>Personalizado</option>}
              </select>
            </label>
            {isInteriorEndpoint(settings[end]) && (
              <p className="anchor-note">
                Llamada interior: sigue este punto dentro de la capa al moverla y no genera aviso de cruce.
              </p>
            )}
            <DesignRange
              label={`Separación de ${end === "start" ? "inicio" : "final"}`}
              {...connectorGapLimits}
              value={Math.round(settings[end].gap ?? 0)}
              unit=" px"
              onChange={(gap) => setPoint(end, { x: settings[end].x, y: settings[end].y }, reference, Boolean(settings[end].auto), gap)}
            />
          </>
        )}
        <div className="fields">
          {(["x", "y"] as const).map((axis) => (
            <NumberField key={axis} label={`${label} ${axis.toUpperCase()} (${reference ? "0–1" : "px"})`}
              value={reference && settings[end].auto ? Number(point[axis].toFixed(2)) : point[axis]}
              min={reference ? 0 : -1e9} max={reference ? 1 : 1e9}
              onChange={(value) => setPoint(end, { ...point, [axis]: value }, reference, false)} />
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
    <ConnectorClearanceNotice item={item} layers={layers} change={change} />
    <p className="anchor-note">Arrastra un extremo sobre una capa para fijarlo a sus bordes o al centro automático.
      Usa Alt para dejarlo libre. En una capa, 0 es el borde izquierdo o superior y 1 el derecho o inferior.</p>
  </>;
}
