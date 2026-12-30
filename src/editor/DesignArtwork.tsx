import { Circle, Ellipse, Group, Line, Path, Rect, Shape, Text } from "react-konva";
import { AuroraBackground } from "./AuroraBackground";
import { isAuroraStyle } from "./auroraBackground";
import {
  defaultGradientEnd, defaultGradientMiddle, gradientAngleOf, isRadialStyle, patternDensity,
  spectrumGradientEnd, type TechStyle,
} from "./designs";
import { wordmarkFont } from "./fonts";
import type { LayerData } from "./model";
import { canvasTextNodeName, TextArtwork } from "./TextArtwork";
import type { WordTextRevealProp } from "./WordTextArtwork";
import { HalftoneRectShadow } from "./HalftoneShadowArtwork";
import { handDrawnRectPath } from "./handDrawnBorder";
import { textEffects } from "./textEffects";
import { PlainTextExtrusion } from "./PlainTextExtrusion";
import { textEffectsWithoutShadow, textExtrusionPlan } from "./textExtrusion";
import { TechTexture } from "./TechTextures";
import { EditorialTexture } from "./EditorialTextures";
import { isEditorialPattern } from "./editorialPatterns";
import { badgeFillProps, linearGradientProps } from "./gradientFill";
import { shapeShadowProps } from "./shapeShadow";
import { backdropBlurRadius } from "./backdropBlur";
import { badgeBorderProps } from "./badgeBorder";
import { borderStrokePaintProps } from "./borderGradient";
import { badgeCornerRadius, badgeTextBox } from "./badgeLayout";

/** Dibuja el degradado en la caja de la capa. Los fondos Espectro anteriores conservan su paleta original. */
export function GradientArtwork({ item, radialScale = 1 }: { item: LayerData; radialScale?: number }) {
  const { width, height, color, style, design } = item;
  if (isAuroraStyle(style)) return <AuroraBackground item={item} />;
  const endColor = design?.endColor ?? defaultGradientEnd;
  if (isRadialStyle(style)) {
    const halo = style === "backgroundHalo";
    const center = { x: width * (halo ? 0.76 : 0.5), y: height * (halo ? 0.34 : 0.5) };
    // El radial alcanza la esquina. El halo concentra la luz en un extremo y deja más espacio en sombra.
    const radius = (halo ? Math.hypot(width * 0.64, height * 0.55) : Math.hypot(center.x, center.y)) * radialScale;
    return <Rect width={width} height={height} fillRadialGradientStartPoint={center}
      fillRadialGradientEndPoint={center} fillRadialGradientStartRadius={0}
      fillRadialGradientEndRadius={radius}
      fillRadialGradientColorStops={[0, color, 1, endColor]} />;
  }
  // Espectro conserva sus colores intermedios al cambiar la dirección o el último color.
  const balance = (design?.balance ?? 50) / 100;
  // Desplazamiento suave `±0.10` respecto al equilibrio neutro `0.5` para que `ambientBackground: "breathe"` respire en todos los degradados.
  const breatheShift = balance - 0.5;
  let stops: (string | number)[] = [0, color, 1, endColor];
  if (style === "gradientLinear" && Math.abs(breatheShift) >= 0.001) {
    stops = breatheShift > 0
      ? [Math.min(0.25, breatheShift), color, 1, endColor]
      : [0, color, Math.max(0.75, 1 + breatheShift), endColor];
  } else if (style === "spectrum") {
    const midA = Math.max(0.08, Math.min(0.7, 0.42 + breatheShift * 0.6));
    const midB = Math.max(midA + 0.12, Math.min(0.92, 0.78 + breatheShift * 0.6));
    stops = [0, "#e7d9f7", midA, color, midB, "#9b8ddb", 1, design?.endColor ?? spectrumGradientEnd];
  } else if (style === "gradientTrio") {
    stops = [0, color, balance, design?.middleColor ?? defaultGradientMiddle, 1, endColor];
  } else if (style === "backgroundSplit") {
    // Al repetir el mismo punto, los colores se tocan en un corte definido.
    stops = [0, color, balance, color, balance, endColor, 1, endColor];
  }
  if (style === "spectrum" && design?.angle === undefined) {
    return <Rect width={width} height={height}
      fillLinearGradientStartPoint={{ x: 0, y: height }} fillLinearGradientEndPoint={{ x: width, y: 0 }}
      fillLinearGradientColorStops={stops} />;
  }
  return <Rect width={width} height={height} {...linearGradientProps(width, height, gradientAngleOf(item), stops)} />;
}

/** Dibuja un patrón tecnológico. La densidad cuenta repeticiones y el grosor es un porcentaje del trazo base. */
export function PatternArtwork({ item, style }: { item: LayerData; style: TechStyle }) {
  const { width, height, ink, design } = item;
  const count = design?.density ?? patternDensity(style);
  const weight = (design?.stroke ?? 100) / 100;
  // Limita el trazo por la caja para que una miniatura o una capa diminuta sigan siendo legibles.
  const stroke = Math.min(width, height, 150) * 0.014 * weight;
  const indices = Array.from({ length: count }, (_, index) => index);
  if (style === "rings") {
    return <Group clipWidth={width} clipHeight={height}>
      {indices.map((index) => {
        // Conserva el alcance de las 16 órbitas originales al cambiar la separación entre ellas.
        const offset = index * 15 / (count - 1);
        return <Ellipse key={index} x={width * 0.69} y={height * 0.5}
          radiusX={width * (0.2 + offset * 0.038)} radiusY={height * (0.32 + offset * 0.05)}
          rotation={-35} stroke={ink} opacity={0.5} strokeWidth={1.6 * weight} />;
      })}
    </Group>;
  }
  if (style === "wave") {
    // La combinación de dos ondas dibuja una señal que no cambia al volver a abrir o exportar el anuncio.
    const bar = Math.min(width * 0.8 / count, width * 46 / count / 80 * weight);
    return indices.map((index) => {
      const barHeight = (0.13 + 0.87 * Math.abs(Math.sin(index * 1.73) * Math.cos(index * 0.24))) * height;
      return <Rect key={index} x={index * width / count} y={(height - barHeight) / 2}
        width={bar} height={barHeight} fill={ink} cornerRadius={2} />;
    });
  }
  if (style === "techPulse") {
    // Un par de picos de distinta altura por segmento forma el pulso sin depender del tamaño de la caja.
    const levels = [0.68, 0.68, 0.22, 0.78, 0.42, 0.68];
    const points = indices.flatMap((index) => [width * index / (count - 1), height * levels[index % levels.length]]);
    return <Group clipWidth={width} clipHeight={height}>
      <Line points={points} stroke={ink} strokeWidth={stroke * 2} lineCap="round" lineJoin="round" />
    </Group>;
  }
  if (style === "techHex" || style === "techScan" || style === "techBars" || style === "techScope") {
    return <TechTexture item={item} style={style} count={count} stroke={stroke} />;
  }
  if (isEditorialPattern(style)) {
    return <EditorialTexture item={item} style={style} count={count} stroke={stroke} />;
  }
  // Usa celdas casi cuadradas cuando es posible y limita las filas para evitar demasiados elementos en banners verticales.
  const rows = Math.min(60, Math.max(3, Math.round(count * height / width)));
  const cellWidth = width / count, cellHeight = height / rows;
  const rowIndices = Array.from({ length: rows }, (_, index) => index);
  if (style === "techGrid") {
    const path = [
      ...indices.map((x) => `M${(x + 0.5) * cellWidth} 0v${height}`),
      ...rowIndices.map((y) => `M0 ${(y + 0.5) * cellHeight}h${width}`),
    ].join(" ");
    return <Group clipWidth={width} clipHeight={height}>
      <Path data={path} stroke={ink} strokeWidth={stroke} />
    </Group>;
  }
  if (style === "techDots") {
    const radius = Math.min(cellWidth, cellHeight) * Math.min(0.4, 0.12 * weight);
    // Agrupa los puntos en un solo trazado para que aumentar la densidad no cree miles de nodos en Konva.
    return <Shape width={width} height={height} fill={ink} listening={false}
      sceneFunc={(context, shape) => {
        context.beginPath();
        for (const row of rowIndices) {
          for (const column of indices) {
            const x = (column + 0.5) * cellWidth, y = (row + 0.5) * cellHeight;
            context.moveTo(x + radius, y);
            context.arc(x, y, radius, 0, 2 * Math.PI, false);
          }
        }
        context.fillStrokeShape(shape);
      }} />;
  }
  // Las pistas alternan los lados y terminan en un pad, como los recorridos de una tarjeta electrónica.
  return <Group clipWidth={width} clipHeight={height}>
    {indices.map((index) => {
      const y = (index + 0.5) * height / count;
      const side = index % 2 === 0 ? 1 : -1;
      const x = side === 1 ? 0 : width;
      const bend = x + side * width * (0.12 + (index % 5) * 0.055);
      const end = bend + side * width * 0.19;
      const offset = height / count * 0.31 * side;
      return <Group key={index}>
        <Line points={[x, y, bend, y, bend + side * width * 0.055, y + offset, end, y + offset]}
          stroke={ink} strokeWidth={stroke} lineJoin="round" />
        <Circle x={end} y={y + offset} radius={stroke * 1.5} fill={ink} />
      </Group>;
    })}
  </Group>;
}

// Los emblemas se dibujan en una caja de 24 unidades. El logo los escala según su altura y ancho disponibles.
const brandSymbols: Partial<Record<LayerData["style"], string>> = {
  brandChip: "M5 5h14v14H5z M9 9h6v6H9z M8 1v4m4-4v4m4-4v4M8 19v4m4-4v4m4-4v4M1 8h4m-4 4h4m-4 4h4m14-8h4m-4 4h4m-4 4h4",
  brandScreen: "M2 4h20v13H2z M12 17v4m-5 0h10 M6 12l3-3 3 3 5-5",
  brandLaptop: "M4 5H20V16H4Z M4 16L1 20H23L20 16 M9 20H15",
  brandShield: "M12 2L21 6V11Q20 18 12 22Q4 18 3 11V6Z M7.5 12L10.5 15L16.5 9",
  brandLink: "M9 16L6 19A3.6 3.6 0 0 1 1 14L6 9A3.6 3.6 0 0 1 11 9 M15 8L18 5A3.6 3.6 0 0 1 23 10L18 15A3.6 3.6 0 0 1 13 15 M8 16L16 8",
  brandHex: "M12 1L22 6.5V17.5L12 23L2 17.5V6.5Z M2 6.5L12 12L22 6.5 M12 12V23 M7 4L17 9.25V13.5",
  brandSpark: "M12 2Q13 10 22 12Q13 14 12 22Q10 14 2 12Q10 10 12 2Z M19 2V7M16.5 4.5H21.5",
  brandWrench: "M13 4Q16 1 21 3L17 7L18 10L21 11L24 8Q24 15 17 15H15L6 23Q4 24 2 22Q0 20 2 18L10 10V8Q10 5 13 4Z",
  brandPackage: "M12 2L22 7V17L12 22L2 17V7Z M2 7L12 12L22 7 M12 12V22 M7 4.5L17 9.5V14",
  brandBolt: "M13 1L4 13H11L10 23L20 10H13Z",
};

/** Dibuja el símbolo y el texto del logo. Los efectos del texto también se aplican a las letras del trazo original. */
export function BrandArtwork({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  const { style, height, width, ink } = item;
  if (style === "wordmark") {
    // En una caja alta, reduce el símbolo para reservar espacio al texto. En la muestra original conserva las medidas.
    const signHeight = Math.min(height, width * 0.3);
    const top = (height - signHeight) / 2;
    const textStart = signHeight * 1.2;
    const fontSize = signHeight * 0.69;
    const brandText = fontsReady ? item.text : "";
    const effects = textEffects(item.design, fontSize);
    const extrusion = textExtrusionPlan(item.design, fontSize);
    const frontEffects = extrusion ? textEffectsWithoutShadow(effects) : effects;
    return <>
      <Line
        y={top}
        points={[0, signHeight * 0.69, signHeight * 0.16, signHeight * 0.39, signHeight * 0.3, signHeight * 0.74,
          signHeight * 0.52, signHeight * 0.18, signHeight * 0.66, signHeight * 0.67, signHeight * 0.8, signHeight * 0.36,
          signHeight * 0.94, signHeight * 0.57]}
        stroke={ink} strokeWidth={signHeight * 0.098} lineJoin="round" lineCap="round" />
      {extrusion && brandText.trim() && (
        <PlainTextExtrusion
          x={textStart}
          width={width - textStart}
          height={height}
          text={brandText}
          fontSize={fontSize}
          fontFamily={wordmarkFont()}
          fontStyle="bold"
          verticalAlign="middle"
          letterSpacing={signHeight * 0.08}
          strokeWidth={effects.strokeWidth ?? 0}
          extrusion={extrusion}
        />
      )}
      <Text name={canvasTextNodeName} x={textStart} width={width - textStart} height={height}
        {...frontEffects}
        verticalAlign="middle" text={brandText} fontFamily={wordmarkFont()}
        fontStyle="bold" letterSpacing={signHeight * 0.08} fontSize={fontSize} fill={ink} />
    </>;
  }
  const symbol = brandSymbols[style];
  // Reserva espacio para el texto incluso al redimensionar el logo a una caja angosta.
  const iconSize = symbol ? Math.min(height * 0.72, width * 0.32, item.fontSize * 1.2) : 0;
  const offset = iconSize * 1.35;
  return <Group>
    {symbol && <Path data={symbol} x={1} y={(height - iconSize) / 2}
      scaleX={iconSize / 24} scaleY={iconSize / 24} stroke={item.design?.symbolColor ?? ink} strokeWidth={1.65}
      lineJoin="round" lineCap="round" />}
    <Group x={offset}>
      <TextArtwork item={{ ...item, width: width - offset }} fontsReady={fontsReady} verticalAlign="middle" />
    </Group>
  </Group>;
}

/** Dibuja el contorno del distintivo y deja que se vea el fondo en los diseños perforados. */
function BadgePlate({ item }: { item: LayerData }) {
  const { width, height, style, color } = item;
  const shortest = Math.min(width, height);
  // La sombra sigue el contorno de la placa y no el texto que va encima.
  const shadow = shapeShadowProps(item.shapeShadow ?? 0, width, height, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle);
  // El borde opcional dibuja un contorno fino sobre cualquier placa rellena sin invertir polígonos en cajas chicas.
  const rawBorder = badgeBorderProps(item);
  const safeStrokeWidth = rawBorder.strokeWidth ? Math.min(rawBorder.strokeWidth, shortest * 0.4) : 0;
  const { stroke: rawStroke, ...restBorder } = rawBorder;
  const border = safeStrokeWidth > 0
    ? { ...restBorder, ...borderStrokePaintProps(item, width, height, rawStroke), strokeWidth: safeStrokeWidth }
    : {};
  const inset = safeStrokeWidth / 2;
  if (style === "badgeCut") {
    // El corte depende del lado más corto para que las esquinas nunca se crucen.
    const cut = shortest * 0.22;
    return <Line points={[cut, inset, width - cut, inset, width - inset, cut, width - inset, height - cut,
      width - cut, height - inset, cut, height - inset, inset, height - cut, inset, cut]} closed fill={color} {...border} {...shadow} />;
  }
  if (style === "badgeOutline") {
    const edge = shortest * 0.045;
    return <Rect x={edge / 2} y={edge / 2} width={width - edge} height={height - edge}
      cornerRadius={shortest * 0.12} stroke={color} strokeWidth={edge} {...shadow} />;
  }
  if (style === "badgeTag") {
    const tip = shortest * 0.39, hole = shortest * 0.066, y = height / 2;
    // El círculo recorre el sentido contrario del contorno para recortar la perforación.
    return <Path fill={color} {...border} {...shadow} data={`M${tip} 0H${width}V${height}H${tip}L0 ${y}Z M${tip * 0.62 - hole} ${y}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0 ${-hole * 2} 0Z`} />;
  }
  if (style === "badgeTicket") {
    const notch = shortest * 0.13, y = height / 2;
    return <Path fill={color} {...border} {...shadow} data={`M0 0H${width}V${y - notch}Q${width - notch * 2} ${y} ${width} ${y + notch}V${height}H0V${y + notch}Q${notch * 2} ${y} 0 ${y - notch}Z`} />;
  }
  if (style === "badgeTab") {
    const cut = shortest * 0.3;
    return <Line points={[inset, inset, width - cut, inset, width - inset, height / 2, width - cut, height - inset, inset, height - inset]}
      closed fill={color} {...border} {...shadow} />;
  }
  if (style === "badgeDouble") {
    const doubleInset = shortest * 0.09;
    // Deja pasar el color del anuncio entre la placa central y el borde exterior.
    return <>
      <Rect x={doubleInset / 4} y={doubleInset / 4} width={width - doubleInset / 2} height={height - doubleInset / 2}
        stroke={color} strokeWidth={doubleInset / 2} cornerRadius={doubleInset * 1.4} {...shadow} />
      <Rect x={doubleInset} y={doubleInset} width={width - doubleInset * 2} height={height - doubleInset * 2}
        fill={color} cornerRadius={doubleInset} {...shadow} />
    </>;
  }
  if (style === "badgePennant") {
    // El corte en V va en el extremo derecho para liberar el inicio del texto o el precio.
    const tail = shortest * 0.27;
    return <Line points={[inset, inset, width - inset, inset, width - tail, height / 2, width - inset, height - inset, inset, height - inset]}
      closed fill={color} {...border} {...shadow} />;
  }
  if (style === "badgeStamp") {
    // Alterna radios en cada diente. Las X y las Y se escalan por separado para banners y cuadrados.
    const points = Array.from({ length: 36 }, (_, index) => {
      const angle = index * Math.PI / 18 - Math.PI / 2;
      const radius = index % 2 === 0 ? 0.5 : 0.435;
      return [(0.5 + Math.cos(angle) * radius) * width, (0.5 + Math.sin(angle) * radius) * height];
    }).flat();
    return <Line points={points} closed fill={color} {...border} {...shadow} />;
  }
  if (style === "badgeFold") {
    // Una sombra pegada al bisel muestra el doblez sin requerir un segundo color.
    const fold = shortest * 0.29;
    return <>
      <Line points={[inset, inset, width - fold, inset, width - inset, fold, width - inset, height - inset, inset, height - inset]}
        closed fill={color} {...border} {...shadow} />
      <Line points={[width - fold, inset, width - inset, fold, width - fold, fold]} closed fill="#000000" opacity={0.2} />
    </>;
  }
  // La misma figura contiene tanto el relleno sólido como el degradado, el borde, las esquinas, handDrawn y la sombra.
  const rectW = Math.max(1, width - inset * 2);
  const rectH = Math.max(1, height - inset * 2);
  const radius = badgeCornerRadius(item);
  const halftone = item.design?.shadowStyle === "halftone" && (item.shapeShadow ?? 0) > 0;
  // Si montamos HalftoneRectShadow como nodo hermano, omitimos la sombra nativa en la placa principal.
  const plateShadow = halftone ? {} : shadow;
  const handPath = item.design?.handDrawn
    ? handDrawnRectPath(rectW, rectH, radius, item.id || item.name)
    : undefined;
  const mainShape = handPath
    ? <Path
      x={inset}
      y={inset}
      data={handPath}
      {...badgeFillProps(item)}
      {...border}
      {...plateShadow}
    />
    : <Rect
      x={inset}
      y={inset}
      width={rectW}
      height={rectH}
      {...badgeFillProps(item)}
      {...border}
      {...plateShadow}
      cornerRadius={radius}
    />;
  if (!halftone) return mainShape;
  return <Group>
    <HalftoneRectShadow
      x={inset}
      y={inset}
      width={rectW}
      height={rectH}
      cornerRadius={radius}
      pathData={handPath}
      strength={item.shapeShadow ?? 0}
      color={item.design?.shapeShadowColor}
    />
    {mainShape}
  </Group>;
}

/** Ajusta el texto dentro de la placa respetando recortes estructurales, borde y relleno interior `design.padding`. */
export function BadgeArtwork({
  item,
  fontsReady,
  countUp = 1,
  textReveal,
}: {
  item: LayerData;
  fontsReady: boolean;
  countUp?: number;
  textReveal?: WordTextRevealProp;
}) {
  const inner = badgeTextBox(item);
  // Con vidrio esmerilado activo, la opacidad regula solo el tinte de la placa para mantener el texto legible al 100 %.
  const glass = backdropBlurRadius(item) > 0;
  return <>
    <Group opacity={glass ? item.opacity : 1}>
      <BadgePlate item={item} />
    </Group>
    <Group x={inner.x} y={inner.y}>
      <TextArtwork
        item={{ ...item, width: inner.width, height: inner.height }}
        fontsReady={fontsReady}
        countUp={countUp}
        textReveal={textReveal}
      />
    </Group>
  </>;
}
