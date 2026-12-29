import { Group, Line, Path, Rect } from "react-konva";
import { arcPath, arcSettings, isArcStyle } from "./arcGeometry";
import { badgeBorderProps, isBorderedGraphicStyle, shapeBorderGeometry } from "./badgeBorder";
import { borderStrokePaintProps } from "./borderGradient";
import { bubbleBorderInset, bubblePath, isBubbleStyle } from "./bubbleGeometry";
import { cardAccentBarFillProps, cardAccentBarGeometry } from "./cardAccentBar";
import { ChartArtwork } from "./ChartArtwork";
import { ChartWithFootnote } from "./ChartFootnoteArtwork";
import { isChartStyle } from "./chartGeometry";
import { DimensionLineArtwork } from "./DimensionLineArtwork";
import { isDimensionLineStyle } from "./dimensionLineGeometry";
import { DumbbellChartArtwork } from "./DumbbellChartArtwork";
import { isDumbbellChartStyle } from "./dumbbellChartGeometry";
import { FunnelChartArtwork } from "./FunnelChartArtwork";
import { isFunnelChartStyle } from "./funnelChartGeometry";
import { ProgressRingArtwork } from "./ProgressRingArtwork";
import { isProgressRingStyle } from "./progressRingGeometry";
import { WaffleChartArtwork } from "./WaffleChartArtwork";
import { isWaffleChartStyle } from "./waffleChartGeometry";
import { framePath, isFrameStrokeStyle } from "./frameGeometry";
import { shapeFillProps } from "./gradientFill";
import { graphics, type GraphicStyle } from "./graphics";
import { HalftoneRectShadow } from "./HalftoneShadowArtwork";
import { handDrawnRectPath, handDrawnSpeechBubblePath } from "./handDrawnBorder";
import { layerFlipState } from "./layerFlip";
import type { LayerData } from "./model";
import { isProgressBarStyle, progressBarGeometry } from "./progressBarGeometry";
import { PictogramChartArtwork } from "./PictogramChartArtwork";
import { isPictogramChartStyle } from "./pictogramChartGeometry";
import type { Bitmap } from "./photoRender";
import { QrCodeArtwork } from "./QrCodeArtwork";
import { isQrCodeStyle } from "./qrCodeGeometry";
import { RatingStarsArtwork } from "./RatingStarsArtwork";
import { isRatingStarsStyle } from "./ratingStarsGeometry";
import { rectBorderGeometry, rectCornerRadius } from "./rectDesign";
import { isRuleLineStyle, ruleLineGeometry } from "./ruleLineGeometry";
import { shapeShadowProps } from "./shapeShadow";
import { speedLinesPath } from "./speedLinesGeometry";
import { washiPatternCanvas, waxSealHighlightPath, waxSealShadowArcPath } from "./stationeryPatterns";
import { MultiSeriesArtwork } from "./MultiSeriesArtwork";
import { isMultiSeriesStyle } from "./multiSeriesChart";
import { StackedBarArtwork } from "./StackedBarArtwork";
import { isStackedBarStyle } from "./stackedBarGeometry";
import { TableArtwork } from "./TableArtwork";
import { isTableStyle } from "./tableGeometry";
import { isTicketStyle, ticketBaseSize, ticketOuterSvgPath, ticketPerforationGeometry } from "./ticketGeometry";
import { TimelineArtwork } from "./TimelineArtwork";
import { isTimelineStyle } from "./timelineGeometry";

/** Convierte un color hexadecimal #rrggbb y una opacidad de 0 a 1 en una cadena rgba para Konva. */
function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Dibuja un halo radial suave que se funde a transparente en los bordes de la caja.
 * Escala un cuadrado base de 100×100 para adaptarse de forma elíptica a cualquier ancho y alto.
 */
function SpotlightArtwork({ item }: { item: LayerData }) {
  const { width, height, color, design } = item;
  // design.balance (10 a 90 %) controla qué tan amplio y suave es el núcleo del foco de luz.
  const softness = (design?.balance ?? 40) / 100;
  const midStop = Math.min(0.82, Math.max(0.12, softness * 0.65));
  const outerStop = Math.min(0.95, Math.max(midStop + 0.08, softness + (1 - softness) * 0.45));
  return <Rect
    width={100}
    height={100}
    scaleX={width / 100}
    scaleY={height / 100}
    fillRadialGradientStartPoint={{ x: 50, y: 50 }}
    fillRadialGradientEndPoint={{ x: 50, y: 50 }}
    fillRadialGradientStartRadius={0}
    fillRadialGradientEndRadius={50}
    fillRadialGradientColorStops={[
      0, hexToRgba(color, 1),
      midStop, hexToRgba(color, 0.55),
      outerStop, hexToRgba(color, 0.16),
      1, hexToRgba(color, 0),
    ]}
  />;
}

/**
 * Dibuja las formas vectoriales del catálogo, los marcos con grosor real y el halo de luz radial.
 * Comparte el mismo renderizado entre el lienzo interactivo, la medición y la exportación PNG.
 */
export function GraphicArtwork({
  item,
  image,
  dataReveal = 1,
  strokeReveal = 1,
}: {
  item: LayerData & { style: GraphicStyle };
  image?: Bitmap;
  dataReveal?: number;
  strokeReveal?: number;
}) {
  const { width: w, height: h, style } = item;
  if (style === "plain") {
    // El rectángulo básico admite degradado, esquinas redondeadas proporcionales (frameCut), borde sólido/discontinuo,
    // contorno hecho a mano (handDrawn) y sombra suave, dura o de semitono cómic (halftone).
    const { strokeWidth, inset, stroke, dash } = rectBorderGeometry(item);
    const radius = rectCornerRadius(item);
    const rectW = Math.max(1, w - inset * 2);
    const rectH = Math.max(1, h - inset * 2);
    const halftone = item.design?.shadowStyle === "halftone" && (item.shapeShadow ?? 0) > 0;
    // Si montamos HalftoneRectShadow como nodo hermano, omitimos la sombra nativa en la placa principal.
    const shadow = halftone
      ? {}
      : shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle);
    const borderProps = strokeWidth > 0
      ? {
        ...borderStrokePaintProps(item, rectW, rectH, stroke),
        strokeWidth,
        lineJoin: "round" as const,
        ...(dash ? { dash, lineCap: "round" as const } : {}),
      }
      : {};
    const handPath = item.design?.handDrawn
      ? handDrawnRectPath(rectW, rectH, radius, item.id || item.name)
      : undefined;
    const mainShape = handPath
      ? <Path
        x={inset}
        y={inset}
        data={handPath}
        {...shapeFillProps(item, rectW, rectH)}
        {...borderProps}
        {...shadow}
      />
      : <Rect
        x={inset}
        y={inset}
        width={rectW}
        height={rectH}
        {...shapeFillProps(item, rectW, rectH)}
        cornerRadius={radius}
        {...borderProps}
        {...shadow}
      />;
    const accentBar = !handPath ? cardAccentBarGeometry(item, rectW, rectH, inset) : null;
    const accentOverlay = accentBar ? (
      <Group
        listening={false}
        clipFunc={(ctx) => {
          ctx.beginPath();
          if (radius > 0) ctx.roundRect(inset, inset, rectW, rectH, radius);
          else ctx.rect(inset, inset, rectW, rectH);
          ctx.closePath();
        }}
      >
        <Rect
          x={accentBar.x}
          y={accentBar.y}
          width={accentBar.width}
          height={accentBar.height}
          {...cardAccentBarFillProps(accentBar)}
        />
      </Group>
    ) : null;
    if (!halftone && !accentOverlay) return mainShape;
    return <Group>
      {halftone && <HalftoneRectShadow
        x={inset}
        y={inset}
        width={rectW}
        height={rectH}
        cornerRadius={radius}
        pathData={handPath}
        strength={item.shapeShadow ?? 0}
        color={item.design?.shapeShadowColor}
      />}
      {mainShape}
      {accentOverlay}
    </Group>;
  }
  if (isProgressBarStyle(style)) {
    // La barra de progreso dibuja pista de fondo, relleno activo (sólido o degradado) y contorno opcional por encima.
    // Cuando `design.segments` está entre 2 y 12, dibuja bloques iguales estilo historias con relleno progresivo.
    const bar = progressBarGeometry(item, dataReveal);
    const shadow = shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle);
    if (bar.segmentBoxes.length > 0) {
      return <Group>
        {bar.segmentBoxes.map((seg) => <Group key={seg.index}>
          <Rect
            x={seg.trackX}
            y={bar.inset}
            width={seg.trackWidth}
            height={seg.trackHeight}
            fill={bar.trackColor}
            cornerRadius={seg.radius}
            {...shadow}
          />
          {seg.fillWidth > 0 && <Rect
            x={seg.innerX}
            y={bar.innerInset}
            width={seg.fillWidth}
            height={seg.innerHeight}
            {...(seg.isActive && bar.activeSegmentColor
              ? { fill: bar.activeSegmentColor }
              : shapeFillProps(item, seg.innerWidth, seg.innerHeight))}
            cornerRadius={seg.fillRadius}
          />}
          {bar.strokeWidth > 0 && <Rect
            x={seg.trackX}
            y={bar.inset}
            width={seg.trackWidth}
            height={seg.trackHeight}
            cornerRadius={seg.radius}
            {...borderStrokePaintProps(item, seg.trackWidth, seg.trackHeight, bar.stroke)}
            strokeWidth={bar.strokeWidth}
            lineJoin="round"
            {...(bar.dash ? { dash: bar.dash, lineCap: "round" as const } : {})}
          />}
        </Group>)}
      </Group>;
    }
    return <Group>
      <Rect
        x={bar.inset}
        y={bar.inset}
        width={bar.trackWidth}
        height={bar.trackHeight}
        fill={bar.trackColor}
        cornerRadius={bar.radius}
        {...shadow}
      />
      {bar.fillWidth > 0 && <Rect
        x={bar.innerInset}
        y={bar.innerInset}
        width={bar.fillWidth}
        height={bar.innerHeight}
        {...shapeFillProps(item, bar.innerWidth, bar.innerHeight)}
        cornerRadius={bar.fillRadius}
      />}
      {bar.strokeWidth > 0 && <Rect
        x={bar.inset}
        y={bar.inset}
        width={bar.trackWidth}
        height={bar.trackHeight}
        cornerRadius={bar.radius}
        {...borderStrokePaintProps(item, bar.trackWidth, bar.trackHeight, bar.stroke)}
        strokeWidth={bar.strokeWidth}
        lineJoin="round"
        {...(bar.dash ? { dash: bar.dash, lineCap: "round" as const } : {})}
      />}
    </Group>;
  }
  if (style === "spotlight") return <SpotlightArtwork item={item} />;
  if (isQrCodeStyle(style)) return <QrCodeArtwork item={item} logoImage={image} />;
  if (isRatingStarsStyle(style)) return <RatingStarsArtwork item={item} reveal={dataReveal} />;
  if (isTimelineStyle(style)) return <TimelineArtwork item={item} reveal={dataReveal} />;
  // `table` conserva hoy entrada de capa completa; el punto queda listo para un futuro revelado fila por fila.
  if (isTableStyle(style)) return <TableArtwork item={item} />;
  if (isStackedBarStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <StackedBarArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isDumbbellChartStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <DumbbellChartArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isMultiSeriesStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <MultiSeriesArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isPictogramChartStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <PictogramChartArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isFunnelChartStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <FunnelChartArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isProgressRingStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <ProgressRingArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isWaffleChartStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <WaffleChartArtwork item={chartItem} reveal={dataReveal} />} />;
  if (isChartStyle(style)) return <ChartWithFootnote item={item} render={(chartItem) => <ChartArtwork item={chartItem} reveal={dataReveal} />} />;
  if (style === "speedLines") {
    // Las líneas de velocidad se trazan en píxeles reales para mantener puntas afiladas en cualquier proporción.
    return <Path data={speedLinesPath(w, h, item.design)} fill={item.color} />;
  }
  if (isFrameStrokeStyle(style)) {
    // Los marcos paramétricos se calculan en píxeles reales para mantener un trazo uniforme sin deformarse.
    return <Path data={framePath(style, w, h, item.design)} fill={item.color}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)} />;
  }
  if (isRuleLineStyle(style)) {
    // La línea divisoria se traza en píxeles reales sobre el eje mayor; con `drawStroke` extiende el punto final.
    const safeReveal = Math.max(0, Math.min(1, Number.isFinite(strokeReveal) ? strokeReveal : 1));
    if (safeReveal <= 0.001) return null;
    const rule = ruleLineGeometry(item);
    const [x1, y1, x2, y2] = rule.points;
    const points = safeReveal < 1 ? [x1, y1, x1 + (x2 - x1) * safeReveal, y1 + (y2 - y1) * safeReveal] : rule.points;
    return <Line
      points={points}
      stroke={item.color}
      strokeWidth={rule.strokeWidth}
      lineCap={rule.lineCap}
      {...(rule.dash ? { dash: rule.dash } : {})}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
    />;
  }
  if (isDimensionLineStyle(style)) return <DimensionLineArtwork item={item} strokeReveal={strokeReveal} />;
  if (isBubbleStyle(style)) {
    // Los globos se calculan en píxeles reales para que la cola, las burbujas y el borde mantengan proporción.
    const rawBorder = badgeBorderProps(item);
    const inset = bubbleBorderInset(w, h, rawBorder.strokeWidth ?? 0);
    const safeStrokeWidth = inset * 2;
    const { stroke: rawStroke, ...restBorder } = rawBorder;
    const border = safeStrokeWidth > 0
      ? { ...restBorder, ...borderStrokePaintProps(item, w, h, rawStroke), strokeWidth: safeStrokeWidth }
      : {};
    const path = style === "speechBubble" && item.design?.handDrawn
      ? handDrawnSpeechBubblePath(w, h, item.design, inset, item.id || item.name)
      : bubblePath(style, w, h, item.design, inset);
    return <Path data={path} {...shapeFillProps(item, w, h)} {...border}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)} />;
  }
  if (isTicketStyle(style)) {
    // Dibuja el contorno exterior del boleto separado de la línea de perforación vertical,
    // para que el borde cómic (`badgeBorderWidth`) no engrose los guiones interiores.
    const { strokeWidth: safeStrokeWidth, inset, stroke, dash } = shapeBorderGeometry(item);
    const scaleX = Math.max(1, w - inset * 2) / ticketBaseSize.width;
    const scaleY = Math.max(1, h - inset * 2) / ticketBaseSize.height;
    const { flipX, flipY } = layerFlipState(item);
    const signedScaleX = flipX ? -scaleX : scaleX;
    const signedScaleY = flipY ? -scaleY : scaleY;
    const perf = ticketPerforationGeometry(item);
    return <Group>
      <Path
        data={ticketOuterSvgPath}
        x={flipX ? w - inset : inset}
        y={flipY ? h - inset : inset}
        {...shapeFillProps(item, ticketBaseSize.width, ticketBaseSize.height)}
        scaleX={signedScaleX}
        scaleY={signedScaleY}
        {...(safeStrokeWidth > 0 && {
          ...borderStrokePaintProps(item, ticketBaseSize.width, ticketBaseSize.height, stroke),
          strokeWidth: safeStrokeWidth,
          lineJoin: "round" as const,
          strokeScaleEnabled: false,
          ...(dash ? { dash, lineCap: "round" as const } : {}),
        })}
        {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: signedScaleX, y: signedScaleY }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
      />
      <Line
        points={perf.points}
        stroke={perf.color}
        strokeWidth={perf.strokeWidth}
        opacity={perf.opacity}
        lineCap={perf.lineCap}
        {...(perf.dash ? { dash: perf.dash } : {})}
        listening={false}
      />
    </Group>;
  }
  const graphic = graphics[style];
  // Los arcos usan sus ajustes guardados y durante `drawStroke` barren su ángulo de 0 a `arcSweep`.
  const safeStrokeReveal = Math.max(0, Math.min(1, Number.isFinite(strokeReveal) ? strokeReveal : 1));
  if (isArcStyle(style) && safeStrokeReveal <= 0.001) return null;
  const arcDesign = isArcStyle(style) && safeStrokeReveal < 1
    ? { ...item.design, arcSweep: Math.max(1, arcSettings(item.design).arcSweep * safeStrokeReveal) }
    : item.design;
  const path = isArcStyle(style) ? arcPath(style, arcDesign) : graphic.path;
  // Las formas rellenas compatibles y stickers de reacción admiten borde cómic (sólido o discontinuo) sin deformarse al escalar.
  const { strokeWidth: safeStrokeWidth, inset, stroke, dash } = isBorderedGraphicStyle(style)
    ? shapeBorderGeometry(item)
    : { strokeWidth: 0, inset: 0, stroke: undefined, dash: undefined };
  const scaleX = Math.max(1, w - inset * 2) / graphic.width;
  const scaleY = Math.max(1, h - inset * 2) / graphic.height;
  // Aplica espejo horizontal y/o vertical alrededor del centro interior de la forma sin desacomodar su borde ni su sombra.
  const { flipX, flipY } = layerFlipState(item);
  const signedScaleX = flipX ? -scaleX : scaleX;
  const signedScaleY = flipY ? -scaleY : scaleY;
  // La forma está ampliada para llenar la capa. El degradado usa su caja local y la sombra compensa esa escala.
  const basePath = <Path
    data={path}
    x={flipX ? w - inset : inset}
    y={flipY ? h - inset : inset}
    {...shapeFillProps(item, graphic.width, graphic.height)}
    scaleX={signedScaleX}
    scaleY={signedScaleY}
    {...(safeStrokeWidth > 0 && {
      ...borderStrokePaintProps(item, graphic.width, graphic.height, stroke),
      strokeWidth: safeStrokeWidth,
      lineJoin: "round" as const,
      strokeScaleEnabled: false,
      ...(dash ? { dash, lineCap: "round" as const } : {}),
    })}
    {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: signedScaleX, y: signedScaleY }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
  />;
  if (style === "washiTape" && item.design?.tapePattern) {
    // Superpone una trama táctil repetible recortada exactamente al contorno rasgado de la cinta washi.
    const patternTile = washiPatternCanvas(item.design.tapePattern, item.color);
    if (patternTile) {
      return <Group>
        {basePath}
        <Path
          data={path}
          x={flipX ? w - inset : inset}
          y={flipY ? h - inset : inset}
          scaleX={signedScaleX}
          scaleY={signedScaleY}
          fillPatternImage={patternTile as unknown as HTMLImageElement}
          fillPatternRepeat="repeat"
          fillPatternScaleX={1 / Math.max(0.1, scaleX)}
          fillPatternScaleY={1 / Math.max(0.1, scaleY)}
          listening={false}
        />
      </Group>;
    }
  }
  if (style === "waxSeal") {
    // Añade un arco de brillo superior-izquierdo y sombra interior inferior-derecha para simular cera prensada.
    return <Group>
      {basePath}
      <Path
        data={waxSealHighlightPath}
        x={flipX ? w - inset : inset}
        y={flipY ? h - inset : inset}
        scaleX={signedScaleX}
        scaleY={signedScaleY}
        stroke="rgba(255, 255, 255, 0.28)"
        strokeWidth={2.2}
        lineCap="round"
        listening={false}
      />
      <Path
        data={waxSealShadowArcPath}
        x={flipX ? w - inset : inset}
        y={flipY ? h - inset : inset}
        scaleX={signedScaleX}
        scaleY={signedScaleY}
        stroke="rgba(20, 10, 16, 0.22)"
        strokeWidth={2.2}
        lineCap="round"
        listening={false}
      />
    </Group>;
  }
  return basePath;
}
