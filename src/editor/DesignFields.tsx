import { diagonalDesignOf, diagonalDesignPatch, diagonalDesigns } from "./diagonals";
import { arcArrowheads, arcLimits, arcSettings, isArcStyle } from "./arcGeometry";
import { containerPaddingLimits } from "./badgeLayout";
import { isFrameStrokeStyle } from "./frameGeometry";
import { formatRuleLinePx, isRuleLineStyle, ruleLineDashes, ruleLineDashLabels } from "./ruleLineGeometry";
import {
  backgroundDesigns, backgroundPalettes, badgeDesigns, brandDesigns, defaultGradientEnd, defaultGradientMiddle, defaultLineHeight,
  designLimits, gradientAngleOf, hasBrandArtwork, hasBrandSymbol, isBrandStyle, isGradientStyle, isRadialStyle,
  patternDensity, photoFrames, spectrumGradientEnd, techDesignOf, techDesigns, textPresets,
} from "./designs";
import { graphicGroups, graphics, graphicStyles, isGraphicStyle } from "./graphics";
import type { LayerData, PaletteAgreement } from "./model";
import { defaultTextOutlineColor, defaultTextShadowColor } from "./textEffects";
import { BrandColorChoices } from "./BrandColorChoices";
import { GraphicFillFields } from "./GraphicFillFields";
import { defaultAuroraBalance } from "./auroraBackground";
import { BubbleFields } from "./BubbleFields";
import { CardFitControl } from "./CardFitControl";
import { CornerRadiusFields } from "./CornerRadiusFields";
import { FlipFields } from "./FlipFields";
import { PhotoBorderFields } from "./PhotoBorderFields";
import { PhotoFramePaperField } from "./PhotoFramePaperField";
import { defaultHalftoneAngle } from "./editorialPatterns";
import { speedLinesDefaults } from "./speedLinesGeometry";
import { isBubbleStyle } from "./bubbleGeometry";
import { StationeryFields } from "./StationeryFields";
import { TextHighlightFields } from "./TextHighlightFields";
import { TextHollowField } from "./TextHollowField";
import { TextRingFields } from "./TextRingFields";
import { TextShadowOffsetFields } from "./TextShadowOffsetFields";
import { TicketFields } from "./TicketFields";
import { isTicketStyle } from "./ticketGeometry";
import { acceptsShapeShadow, shadowStyleLabels, shadowStyles } from "./shapeShadow";
import { decorativeTextPatch, isDecorativeLayer } from "./textDecorative";
import { changeLayerFont } from "./typography";
import { patchBadgeDesign } from "./gradientFill";
import { stripReflectionDesign } from "./photoReflection";

type FieldProps = {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  patchLayers?: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
  palette?: PaletteAgreement;
  layers?: readonly LayerData[];
  fontsReady?: boolean;
};
type Option = { id: LayerData["style"]; label: string; group?: (typeof graphicGroups)[number] };

// Añade los patrones y tramas al selector de formas para que se pueda reemplazar un diseño desde Propiedades.
const graphicDesigns: readonly Option[] = [
  ...graphicStyles.map((id) => ({ id, label: graphics[id].name, group: graphics[id].group })),
  ...techDesigns.map(({ id, label, group }) => ({ id, label, group })),
];

/** Muestra un selector de diseño y entrega solo una opción del catálogo de la capa. */
function StyleSelect({ options, value, pick, collectionLabel }: {
  options: readonly Option[];
  value: LayerData["style"] | "collection";
  pick: (style: LayerData["style"]) => void;
  collectionLabel?: string;
}) {
  return <label>
    Diseño
    <select value={value} onChange={(event) => {
      const option = options.find(({ id }) => id === event.target.value);
      if (option) pick(option.id);
    }}>
      {collectionLabel && <option value="collection" disabled>{collectionLabel}</option>}
      {options.filter(({ group }) => !group).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      {graphicGroups.map((group) => {
        const entries = options.filter((option) => option.group === group);
        return entries.length > 0 && <optgroup key={group} label={group}>
          {entries.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </optgroup>;
      })}
    </select>
  </label>;
}

/** Muestra un deslizador con su valor actual y la unidad empleada por el dibujo. */
export function DesignRange({ label, value, min, max, step = 1, unit = "", onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return <label>
    <span className="range-title"><span>{label}</span><span aria-hidden="true">{value}{unit}</span></span>
    <input type="range" aria-label={label} aria-valuetext={`${value}${unit}`} min={min} max={max} step={step}
      value={value} onChange={(event) => onChange(event.target.valueAsNumber)} />
  </label>;
}

/** Permite elegir un fondo, aplicar una paleta y ajustar sus colores o dirección. */
function BackgroundFields({ item, change, palette }: FieldProps) {
  const { style, assetId, color, design } = item;
  const gradient = !assetId && isGradientStyle(style);
  return <>
    <StyleSelect options={backgroundDesigns} value={assetId ? "collection" : style}
      collectionLabel={assetId ? "Fondo de colección" : undefined}
      pick={(next) => {
        // Actualiza el nombre sugerido junto al diseño. Conserva los nombres personalizados de la plantilla.
        const previousName = backgroundDesigns.find(({ id }) => id === style)?.label;
        const name = item.name === "Fondo" || item.name === previousName
          ? backgroundDesigns.find(({ id }) => id === next)?.label ?? item.name : item.name;
        change({ style: next, name, assetId: null, maskId: null });
      }} />
    {!assetId && style !== "spectrum" && <label>
      Paleta de fondo
      <select value="" onChange={(event) => {
        const palette = backgroundPalettes.find(({ id }) => id === event.target.value);
        if (!palette) return;
        // La paleta cambia los colores juntos y conserva el ángulo, el corte y las demás propiedades.
        const [start, middleColor, endColor] = palette.colors;
        change({ color: start, design: { ...design, middleColor, endColor } });
      }}>
        <option value="" disabled>Elegir una paleta</option>
        {backgroundPalettes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>}
    <label className="color-line">
      {gradient && style !== "spectrum" ? "Color inicial" : "Color"}
      <input type="color" value={color}
        onChange={(event) => change({ color: event.target.value, assetId: null, maskId: null })} />
    </label>
    <BrandColorChoices value={color} palette={palette} onPick={(hex) => change({ color: hex, assetId: null, maskId: null })} />
    {gradient && <>
      {(style === "gradientTrio" || style === "backgroundAurora") && <label className="color-line">
        Color intermedio
        <input type="color" value={design?.middleColor ?? defaultGradientMiddle}
          onChange={(event) => change({ design: { ...design, middleColor: event.target.value } })} />
      </label>}
      {(style === "gradientTrio" || style === "backgroundAurora") && <BrandColorChoices value={design?.middleColor ?? defaultGradientMiddle} palette={palette}
        onPick={(hex) => change({ design: { ...design, middleColor: hex } })} />}
      <label className="color-line">
        Color final
        <input type="color" value={design?.endColor ?? (style === "spectrum" ? spectrumGradientEnd : defaultGradientEnd)}
          onChange={(event) => change({ design: { ...design, endColor: event.target.value } })} />
      </label>
      <BrandColorChoices value={design?.endColor ?? (style === "spectrum" ? spectrumGradientEnd : defaultGradientEnd)} palette={palette}
        onPick={(hex) => change({ design: { ...design, endColor: hex } })} />
      {!isRadialStyle(style) && <DesignRange
        label={style === "backgroundAurora" ? "Ángulo de la aurora" : "Ángulo del degradado"}
        {...designLimits.angle}
        value={Math.round(gradientAngleOf(item))} unit="°"
        onChange={(angle) => change({ design: { ...design, angle } })} />}
      {(style === "gradientTrio" || style === "backgroundSplit" || style === "backgroundAurora") && <DesignRange
        label={style === "backgroundSplit" ? "Posición del corte" : style === "backgroundAurora" ? "Difusión de la aurora" : "Posición del color intermedio"}
        {...designLimits.balance} value={design?.balance ?? (style === "backgroundAurora" ? defaultAuroraBalance : 50)} unit=" %"
        onChange={(balance) => change({ design: { ...design, balance } })} />}
    </>}
  </>;
}

/** Cambia el recorte visual de una foto, sus esquinas y el borde de tarjeta sobre el marco. */
function PhotoFrameFields({ item, change, palette }: FieldProps) {
  const style = photoFrames.find(({ id }) => id === item.style)?.id ?? "plain";
  const adjustable = style === "photoRounded" || style === "photoChamfer";
  return <>
    <label>
      Marco de imagen
      <select value={style} onChange={(event) => {
        const frame = photoFrames.find(({ id }) => id === event.target.value);
        if (!frame) return;
        // Limpia ajustes incompatibles (como trackColor de fondo de papel) al pasar a plain, Polaroid o película.
        const design = patchBadgeDesign(item, { style: frame.id });
        const hasDesign = Boolean(design && Object.keys(design).length);
        change({ style: frame.id, ...(design ? { design: hasDesign ? design : undefined } : {}) });
      }}>
        {photoFrames.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {style === "photoRounded"
      ? <CornerRadiusFields item={item} change={change} defaultCut={18} minCut={designLimits.frameCut.min} />
      : adjustable && <DesignRange label="Tamaño de las esquinas" {...designLimits.frameCut}
          value={item.design?.frameCut ?? 18} unit=" %"
          onChange={(frameCut) => change({ design: { ...item.design, frameCut } })} />}
    <PhotoFramePaperField item={item} change={change} palette={palette} />
    <PhotoBorderFields item={item} change={change} palette={palette} />
  </>;
}

/** Cambia un logo entre archivo y marca dibujada. Permite dar al símbolo un color propio. */
function BrandFields({ item, change, palette }: FieldProps) {
  const isBrand = hasBrandArtwork(item);
  return <>
    <StyleSelect options={brandDesigns} value={isBrand ? item.style : "plain"} pick={(style) => {
      const nextIsBrand = isBrandStyle(style);
      // Ajusta los permisos solo al pasar de imagen a texto o viceversa. Cambiar de símbolo conserva el permiso elegido.
      if (nextIsBrand === isBrand) {
        change({ style });
        return;
      }
      const nextDesign = nextIsBrand
        ? stripReflectionDesign(item.design)
        : patchBadgeDesign(item, { style, assetId: null });
      change({
        style, assetId: null, maskId: null, enhanced: false, reflection: false,
        editable: [],
        ...(nextIsBrand
          ? { text: item.text || "Tu marca", bold: true, design: nextDesign }
          : nextDesign ? { design: nextDesign } : {}),
      });
    }} />
    {isBrand && hasBrandSymbol(item.style) && <>
      <label className="color-line">
        Color del símbolo
        <input type="color" value={item.design?.symbolColor ?? item.ink}
          onChange={(event) => change({ design: { ...item.design, symbolColor: event.target.value } })} />
      </label>
      <BrandColorChoices value={item.design?.symbolColor ?? item.ink} palette={palette}
        onPick={(symbolColor) => change({ design: { ...item.design, symbolColor } })} />
    </>}
  </>;
}

// Estas etiquetas acompañan las claves que se guardan en el documento y acepta el MCP.
const arrowheadLabels = { none: "Sin puntas", start: "Al inicio", end: "Al final", both: "En ambos extremos" };

/** Ajusta el grosor del anillo y los ángulos y extremos del arco en la caja de la capa. */
function ArcFields({ item, change }: FieldProps) {
  const settings = arcSettings(item.design);
  return <>
    {item.style === "arc" && <>
      <DesignRange label="Inicio del arco" {...arcLimits.arcStart} value={settings.arcStart} unit="°"
        onChange={(arcStart) => change({ design: { ...item.design, arcStart } })} />
      <DesignRange label="Apertura del arco" {...arcLimits.arcSweep} value={settings.arcSweep} unit="°"
        onChange={(arcSweep) => change({ design: { ...item.design, arcSweep } })} />
      <label>
        Puntas de flecha
        {/* Un arco completo cierra los extremos. La opción elegida vuelve a aplicarse al abrirlo. */}
        <select value={settings.arcArrowheads} disabled={settings.arcSweep === 360} onChange={(event) => {
          const value = arcArrowheads.find((head) => head === event.target.value);
          if (value) change({ design: { ...item.design, arcArrowheads: value } });
        }}>
          {arcArrowheads.map((head) => <option key={head} value={head}>{arrowheadLabels[head]}</option>)}
        </select>
      </label>
    </>}
    <DesignRange label="Grosor de la forma" {...arcLimits.arcThickness} value={settings.arcThickness} unit=" %"
      onChange={(arcThickness) => change({ design: { ...item.design, arcThickness } })} />
  </>;
}

/** Permite cambiar de forma o patrón sin perder el color y muestra sus controles de dibujo. */
function GraphicFields({ item, change, patchLayers, palette, layers, fontsReady }: FieldProps) {
  const pattern = techDesignOf(item.style);
  return <>
    <StyleSelect options={graphicDesigns} value={item.style} pick={(style) => {
      const nextPattern = techDesignOf(style);
      // Las formas guardan el relleno en color. Los patrones guardan el trazo en ink.
      const drawingColor = pattern ? item.ink : item.color;
      const previousName = graphicDesigns.find(({ id }) => id === item.style)?.label;
      const name = item.name === previousName
        ? graphicDesigns.find(({ id }) => id === style)?.label ?? item.name : item.name;
      // Un patrón o un conector no tiene placa. Al elegirlo se suelta la sombra corta y el borde del rectángulo.
      const keepShadow = acceptsShapeShadow({ kind: item.kind, style });
      const design = patchBadgeDesign(item, { style });
      change({
        style, name,
        ...(nextPattern ? { ink: drawingColor } : { color: drawingColor }),
        ...(!keepShadow && item.shapeShadow !== undefined ? { shapeShadow: undefined } : {}),
        ...(design && { design }),
      });
    }} />
    {item.style === "plain" && (
      <>
        <CornerRadiusFields item={item} change={change} defaultCut={0} minCut={0} />
        <DesignRange
          label="Relleno interior"
          {...containerPaddingLimits}
          step={1}
          value={item.design?.padding ?? 0}
          unit=" px"
          onChange={(value) => {
            const { padding: _removed, ...rest } = item.design ?? {};
            change({ design: value > 0 ? { ...rest, padding: value } : Object.keys(rest).length ? rest : undefined });
          }}
        />
        <CardFitControl item={item} layers={layers} fontsReady={fontsReady} change={change} />
      </>
    )}
    <GraphicFillFields item={item} change={change} palette={palette} />
    {isBubbleStyle(item.style) && (
      <BubbleFields item={item} layers={layers} fontsReady={fontsReady} change={change} patchLayers={patchLayers} />
    )}
    <FlipFields item={item} change={change} />
    {pattern && <>
      <DesignRange label="Densidad" {...designLimits.density} value={item.design?.density ?? patternDensity(pattern.id)}
        onChange={(density) => change({ design: { ...item.design, density } })} />
      <DesignRange label="Grosor del patrón" {...designLimits.stroke} value={item.design?.stroke ?? 100} unit=" %"
        onChange={(stroke) => change({ design: { ...item.design, stroke } })} />
      {pattern.id === "patHalftone" && (
        <DesignRange label="Dirección" {...designLimits.angle} value={item.design?.angle ?? defaultHalftoneAngle} unit="°"
          onChange={(angle) => change({ design: { ...item.design, angle } })} />
      )}
    </>}
    {isArcStyle(item.style) && <ArcFields item={item} change={change} />}
    {isFrameStrokeStyle(item.style) && (
      <DesignRange label="Grosor del marco" {...designLimits.stroke} value={item.design?.stroke ?? 100} unit=" %"
        onChange={(stroke) => change({ design: { ...item.design, stroke } })} />
    )}
    {isRuleLineStyle(item.style) && <>
      {/* Muestra el porcentaje guardado junto al grosor real en píxeles calculado con el mismo motor del lienzo. */}
      <DesignRange
        label="Grosor de la línea"
        {...designLimits.stroke}
        value={item.design?.stroke ?? 100}
        unit={` % (${formatRuleLinePx(item.width, item.height, item.design?.stroke ?? 100)} px)`}
        onChange={(stroke) => change({ design: { ...item.design, stroke } })}
      />
      <label>
        Estilo de línea
        <select
          value={item.design?.lineDash ?? "solid"}
          onChange={(event) => {
            const next = ruleLineDashes.find((option) => option === event.target.value);
            if (next) change({ design: { ...item.design, lineDash: next } });
          }}
        >
          {ruleLineDashes.map((option) => (
            <option key={option} value={option}>{ruleLineDashLabels[option]}</option>
          ))}
        </select>
      </label>
    </>}
    {isTicketStyle(item.style) && <TicketFields item={item} change={change} palette={palette} />}
    <StationeryFields item={item} change={change} />
    {item.style === "spotlight" && (
      <DesignRange label="Suavidad del foco" {...designLimits.balance} value={item.design?.balance ?? 40} unit=" %"
        onChange={(balance) => change({ design: { ...item.design, balance } })} />
    )}
    {item.style === "speedLines" && <>
      <DesignRange label="Cantidad de rayos" {...designLimits.density} value={item.design?.density ?? speedLinesDefaults.density}
        onChange={(density) => change({ design: { ...item.design, density } })} />
      <DesignRange label="Claro central" {...designLimits.balance} value={item.design?.balance ?? speedLinesDefaults.balance} unit=" %"
        onChange={(balance) => change({ design: { ...item.design, balance } })} />
      <DesignRange label="Ángulo" {...designLimits.angle} value={item.design?.angle ?? speedLinesDefaults.angle} unit="°"
        onChange={(angle) => change({ design: { ...item.design, angle } })} />
    </>}
    <label className="check">
      <input
        type="checkbox"
        checked={isDecorativeLayer(item)}
        onChange={(event) => change(decorativeTextPatch(item, event.target.checked))}
      />
      Elemento decorativo (ignora cruces en contenedores)
    </label>
  </>;
}

/** Permite cambiar de variante. Las diagonales dibujadas admiten ancho y reflejo. */
function DiagonalFields({ item, change, active }: FieldProps & { active: NonNullable<ReturnType<typeof diagonalDesignOf>> }) {
  return <>
    <label>
      Diseño
      <select value={active.id} onChange={(event) => {
        const design = diagonalDesigns.find(({ id }) => id === event.target.value);
        if (design && design !== active) change(diagonalDesignPatch(design));
      }}>
        {diagonalDesigns.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {!("assets" in active) && <>
      <DesignRange label="Ancho de las bandas" {...designLimits.stroke} value={item.design?.stroke ?? 100} unit=" %"
        onChange={(stroke) => change({ design: { ...item.design, stroke } })} />
      <FlipFields item={item} change={change} />
    </>}
  </>;
}

/** Aplica formatos al texto actual y ofrece ajustar el espacio entre letras y renglones. */
export function TextDesignFields({ item, change }: FieldProps) {
  const { design } = item;
  return <>
    {item.kind === "text" && <label>
      Estilo de texto
      <select value="" onChange={(event) => {
        const preset = textPresets.find(({ id }) => id === event.target.value);
        if (!preset) return;
        // Se altera la tipografía sobre la caja y el contenido actuales, como al editar los controles separados.
        change({ ...changeLayerFont(item, preset.font), bold: preset.bold,
          fontSize: Math.max(1, Math.min(8192, Math.round(item.height * preset.ratio))),
          design: { ...design, leading: preset.leading, tracking: preset.tracking },
        });
      }}>
        <option value="" disabled>Elegir un estilo</option>
        {textPresets.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>}
    <DesignRange label="Espaciado entre letras" {...designLimits.tracking} step={0.5} value={design?.tracking ?? 0} unit=" %"
      onChange={(tracking) => change({ design: { ...design, tracking } })} />
    <DesignRange label="Interlineado" {...designLimits.leading} step={0.01} value={design?.leading ?? defaultLineHeight} unit="×"
      onChange={(leading) => change({ design: { ...design, leading } })} />
    <TextRingFields item={item} change={change} />
  </>;
}

/** Ofrece color y grosor del contorno, y muestra la intensidad de la sombra como porcentaje. */
export function TextEffectFields({ item, change, palette }: FieldProps) {
  const design = item.design;
  const shadow = designLimits.textShadowOpacity;
  const outlineColor = design?.textOutlineColor ?? defaultTextOutlineColor;
  const shadowColor = design?.textShadowColor ?? defaultTextShadowColor;
  return <>
    <TextHollowField item={item} change={change} />
    <DesignRange label="Grosor del contorno" {...designLimits.textOutlineWidth} step={0.5}
      value={design?.textOutlineWidth ?? 0} unit=" px"
      onChange={(textOutlineWidth) => change({ design: { ...design, textOutlineWidth } })} />
    <label className="color-line">
      Color del contorno
      <input type="color" value={outlineColor}
        onChange={(event) => change({ design: { ...design, textOutlineColor: event.target.value } })} />
    </label>
    <BrandColorChoices value={outlineColor} palette={palette}
      onPick={(textOutlineColor) => change({ design: { ...design, textOutlineColor } })} />
    {/* Konva recibe una proporción. El inspector muestra el equivalente de 0 a 100 %. */}
    <DesignRange label="Intensidad de la sombra" min={shadow.min * 100} max={shadow.max * 100}
      value={Math.round((design?.textShadowOpacity ?? 0) * 100)} unit=" %"
      onChange={(percent) => change({ design: { ...design, textShadowOpacity: percent / 100 } })} />
    <label>
      Estilo de sombra
      <select
        value={design?.shadowStyle ?? "soft"}
        onChange={(event) => {
          const next = shadowStyles.find((option) => option === event.target.value);
          if (next) change({ design: { ...design, shadowStyle: next } });
        }}
      >
        {shadowStyles.map((option) => (
          <option key={option} value={option}>{shadowStyleLabels[option]}</option>
        ))}
      </select>
    </label>
    <label className="color-line">
      Color de la sombra
      <input type="color" aria-label="Color de la sombra" value={shadowColor}
        onChange={(event) => change({ design: { ...design, textShadowColor: event.target.value } })} />
    </label>
    <BrandColorChoices value={shadowColor} palette={palette}
      onPick={(textShadowColor) => change({ design: { ...design, textShadowColor } })} />
    <TextShadowOffsetFields item={item} change={change} />
    <TextHighlightFields item={item} change={change} palette={palette} />
  </>;
}

/** Elige los controles de apariencia que corresponden a la capa seleccionada. */
export function DesignFields({ item, change, patchLayers, palette, layers, fontsReady }: FieldProps) {
  const diagonals = diagonalDesignOf(item);
  if (diagonals) return <DiagonalFields item={item} change={change} active={diagonals} />;
  if (item.kind === "background") return <BackgroundFields item={item} change={change} palette={palette} />;
  if (item.kind === "photo") return <PhotoFrameFields item={item} change={change} palette={palette} />;
  if (item.kind === "logo") return <BrandFields item={item} change={change} palette={palette} />;
  if (item.kind === "badge") return <StyleSelect options={badgeDesigns} value={item.style} pick={(style) => {
    // En un marco sin relleno, el texto blanco de una oferta nueva puede desaparecer sobre un fondo claro.
    const ink = style === "badgeOutline" && item.ink === "#ffffff" ? item.color
      : item.style === "badgeOutline" && item.ink === item.color ? "#ffffff" : item.ink;
    const design = patchBadgeDesign(item, { style });
    change({ style, ink, ...(design && { design }) });
  }} />;
  if (item.kind === "graphic" && !item.assetId && (isGraphicStyle(item.style) || techDesignOf(item.style))) {
    return (
      <GraphicFields
        item={item}
        change={change}
        patchLayers={patchLayers}
        palette={palette}
        layers={layers}
        fontsReady={fontsReady}
      />
    );
  }
  return null;
}
