import { z } from "zod";
import { arcArrowheads, arcLimits } from "./arcGeometry";
import { backdropBlurLimits } from "./backdropBlur";
import { badgeBorderDashes, badgeBorderLimits } from "./badgeBorder";
import { accentBarLimits, accentBarSides } from "./cardAccentBar";
import { containerPaddingLimits } from "./badgeLayout";
import { cornerRadiusLimits } from "./cornerRadius";
import { bubbleTailOffsetLimits, bubbleTailSides } from "./bubbleGeometry";
import {
  chartAffixMaxLength,
  chartDecimalsLimits,
  chartFontSizeLimits,
  chartFormats,
  chartLabelMaxLength,
  chartRefLabelMaxLength,
  chartTickStepLimits,
  chartValueModes,
  donutCenterSubtextMaxLength,
  donutCenterTextMaxLength,
} from "./chartExtras";
import { chartCalloutsSchema } from "./chartCallouts";
import { chartLimits } from "./chartGeometry";
import { chartOrientations } from "./horizontalBarChart";
import { designLimits } from "./designs";
import { photoFadeLimits, photoFadeSides } from "./photoFade";
import { photoKeepZonesSchema } from "./photoKeepZones";
import { photoVignetteLimits } from "./photoVignette";
import {
  photoFilterIntensityLimits,
  photoFilters,
  photoOverlayLimits,
  photoStickerLimits,
  photoToneLimits,
} from "./photoStyle";
import { photoShadowLimits } from "./photoShadow";
import { reflectionHeightLimits, reflectionOpacityLimits } from "./photoReflection";
import { progressBarLimits } from "./progressBarGeometry";
import { qrDotStyles, qrLogoFits, qrLogoShapes, qrLogoSizeLimits } from "./qrCodeGeometry";
import { pictogramShapes } from "./pictogramChartGeometry";
import { chartScales } from "./chartScale";
import { chartSeriesSchema } from "./multiSeriesChart";
import { stackedRowsSchema } from "./stackedBarRows";
import { ruleLineDashes } from "./ruleLineGeometry";
import { shapeBlurLimits } from "./shapeBlur";
import { shadowStyles } from "./shapeShadow";
import { filmLabelMaxLength, tapePatterns } from "./stationeryPatterns";
import { textCurveLimits } from "./textCurve";
import { textShadowOffsetLimits } from "./textEffects";
import { textHighlightLimits } from "./textHighlight";
import { textVerticalAligns } from "./textVerticalAlign";
import { tableDataSchema } from "./tableGeometry";
import { timelineItemSchema, timelineLayouts, timelineLimits, timelineOrientations } from "./timelineGeometry";

const number = z.number();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

/**
 * Esquema estricto de ajustes opcionales `layer.design` del documento v1.
 * Todos los campos son opcionales para mantener 100 % compatibilidad con archivos guardados previamente.
 */
export const layerDesignSchema = z.strictObject({
  endColor: hex.optional(),
  gradientFill: z.boolean().optional().describe("Activa el degradado lineal de dos colores en una cápsula, placa rectangular, forma vectorial rellena o capa de texto sin imagen (en texto va de ink a endColor)."),
  badgeBorderWidth: number.min(badgeBorderLimits.min).max(badgeBorderLimits.max)
    .describe("Grosor del borde exterior en píxeles del diseño para una foto, distintivo relleno, rectángulo gráfico, globo, sticker de reacción o forma vectorial rellena. 0 lo apaga.").optional(),
  badgeBorderColor: hex.describe("Color hexadecimal del borde exterior de una foto, distintivo relleno, rectángulo gráfico, globo, sticker de reacción o forma vectorial rellena.").optional(),
  badgeBorderEndColor: hex.describe("Segundo color hexadecimal opcional para pintar el borde exterior con degradado lineal (efecto vidrio iluminado) desde badgeBorderColor usando design.angle (45° por defecto).").optional(),
  badgeBorderDash: z.enum(badgeBorderDashes)
    .describe("Patrón del borde exterior cuando badgeBorderWidth > 0: solid (continuo, defecto), dashed (guiones) o dotted (punteado).").optional(),
  lineDash: z.enum(ruleLineDashes)
    .describe("Patrón del trazo de una línea divisoria (style ruleLine) o de la perforación vertical de un boleto (style ticket): solid (continua), dashed (guiones) o dotted (punteada).").optional(),
  progress: number.min(progressBarLimits.progress.min).max(progressBarLimits.progress.max)
    .describe("Porcentaje de avance de una barra de progreso (style progressBar), de 0 a 100 (defecto 68).").optional(),
  segments: number.int().min(progressBarLimits.segments.min).max(progressBarLimits.segments.max)
    .describe("Número de bloques iguales de una barra de progreso (style progressBar), de 1 (continua, defecto) a 12 (segmentada estilo historias).").optional(),
  activeSegmentColor: hex
    .describe("Color hexadecimal opcional para resaltar el segmento activo (el último con llenado > 0) en una barra progressBar segmentada (segments >= 2).").optional(),
  trackColor: hex.describe("Color hexadecimal de la pista de fondo en progressBar/ratingStars/gráficas, tarjeta con zona de silencio en qrCode (defecto #ffffff) o color de papel/marco en marcos fotográficos recortados y decorativos (photoPolaroid, photoFilm; no plain).").optional(),
  tapePattern: z.enum(tapePatterns)
    .describe("Trama táctil opcional para cinta washi (style washiTape): stripes (rayas diagonales), polka (lunares) o grain (fibra de papel).").optional(),
  filmLabel: z.string().trim().min(1).max(filmLabelMaxLength)
    .describe("Etiqueta o número corto opcional impreso en el margen de un fotograma de película 35 mm (style photoFilm; hasta 16 caracteres, ej. '05A' o 'VERANO 400').").optional(),
  qrDotStyle: z.enum(qrDotStyles)
    .describe("Estilo visual de los módulos y esquinas (ojos) de un código QR (style qrCode): square (cuadrados clásicos, defecto), rounded (redondeados) o dots (puntos circulares).").optional(),
  qrLogoAssetId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)
    .describe("Identificador de la imagen o logo central dentro de un código QR (style qrCode). Activa automáticamente corrección de errores nivel H (30 %).").optional(),
  qrLogoSize: number.min(qrLogoSizeLimits.min).max(qrLogoSizeLimits.max)
    .describe("Porcentaje del ancho de la matriz reservado para el logo central en qrCode (12 a 28 %, defecto 22 %; > 24 % avisa QR_LOGO_TOO_LARGE).").optional(),
  qrLogoShape: z.enum(qrLogoShapes)
    .describe("Forma de la ventana limpia central del logo en qrCode: rounded (cuadrado redondeado, defecto) o circle (circular).").optional(),
  qrLogoFit: z.enum(qrLogoFits)
    .describe("Encaje de la imagen central dentro de la ventana del QR (style qrCode): contain (completo sin recorte, defecto, ideal para logos transparentes) o cover (llena toda la ventana circular o redondeada, ideal para fotos).").optional(),
  middleColor: hex.optional(),
  symbolColor: hex.optional(),
  textOutlineColor: hex.optional(),
  angle: number.min(designLimits.angle.min).max(designLimits.angle.max).optional(),
  density: number.int().min(designLimits.density.min).max(designLimits.density.max).optional(),
  stroke: number.min(designLimits.stroke.min).max(designLimits.stroke.max)
    .describe("Grosor relativo en porcentaje (1 a 300 %, base 100, no píxeles) para marcos (frame, ovalFrame, photoCorners), tramas, perforación de boletos (ticket) y líneas divisorias ruleLine (donde 100 % equivale al 25 % del lado corto, mínimo 2 px, acotado al lado corto).").optional(),
  balance: number.min(designLimits.balance.min).max(designLimits.balance.max).optional(),
  tracking: number.min(designLimits.tracking.min).max(designLimits.tracking.max).optional(),
  leading: number.min(designLimits.leading.min).max(designLimits.leading.max).optional(),
  textCurve: number.min(textCurveLimits.min).max(textCurveLimits.max)
    .describe("Curvatura del texto en arco, de -100 (sonrisa hacia abajo) a 100 (bóveda hacia arriba). 0 lo deja recto.").optional(),
  textRingUprightBottom: z.boolean()
    .describe("En sellos 360° (style textRing), orienta la mitad inferior para leerse derecha de izquierda a derecha en vez de quedar de cabeza (defecto false).").optional(),
  textRingShape: z.enum(["circle", "ellipse"])
    .describe("En sellos 360° (style textRing), elige contorno circular (circle, defecto) u ovalado adaptado a width × height (ellipse).").optional(),
  textRingRepeat: z.boolean()
    .describe("En sellos 360° (style textRing), repite la frase automáticamente con separador • para llenar el perímetro sin huecos grandes (defecto false).").optional(),
  verticalAlign: z.enum(textVerticalAligns)
    .describe("Alineación vertical dentro de la caja de texto o distintivo: top, middle o bottom.").optional(),
  decorative: z.boolean()
    .describe("Marca una capa de texto libre o gráfico vectorial sin imagen como elemento decorativo: en texto omite contraste, cobertura y margen de seguridad; en gráficos indica que un cruce sobre contenedores (CUTOUT_CONTENT_OVERFLOW) es intencional.").optional(),
  textBalance: z.boolean()
    .describe("Equilibra el ancho de los renglones en títulos o bajadas envueltos automáticamente (capas text o badge sin imagen), conservando el mismo número de líneas.").optional(),
  padding: number.min(containerPaddingLimits.min).max(containerPaddingLimits.max)
    .describe("Relleno interior uniforme en píxeles del diseño (0 a 400) para distintivos y rectángulos gráficos plain sin imagen.").optional(),
  // El contorno se guarda en píxeles del anuncio (0 a 64) y la opacidad de sombra como proporción entre 0 y 1.
  textOutlineWidth: number.min(designLimits.textOutlineWidth.min).max(designLimits.textOutlineWidth.max).optional(),
  textHollow: z.boolean()
    .describe("Modo texto hueco (solo contorno): dibuja únicamente el trazo exterior de las letras sin relleno interior en capas text o badge sin imagen.").optional(),
  // El resaltado por renglón pinta pastillas detrás de cada línea de texto (0 apagado, 1 opaco).
  textHighlightColor: hex.describe("Color hexadecimal del resaltado de fondo por renglón en una capa de texto.").optional(),
  textHighlightOpacity: number.min(textHighlightLimits.min).max(textHighlightLimits.max)
    .describe("Opacidad del resaltado por renglón en una capa de texto, de 0 (apagado) a 1.").optional(),
  textShadowOpacity: number.min(designLimits.textShadowOpacity.min).max(designLimits.textShadowOpacity.max).optional(),
  textShadowColor: hex.describe("Color hexadecimal de la sombra del texto. Si se omite, la sombra queda negra.").optional(),
  textShadowOffsetX: number.min(textShadowOffsetLimits.min).max(textShadowOffsetLimits.max)
    .describe("Desplazamiento horizontal en píxeles del anuncio para la sombra del texto, de -80 a 80.").optional(),
  textShadowOffsetY: number.min(textShadowOffsetLimits.min).max(textShadowOffsetLimits.max)
    .describe("Desplazamiento vertical en píxeles del anuncio para la sombra del texto, de -80 a 80.").optional(),
  textExtrude: z.boolean()
    .describe("Extrusión / sombra 3D larga continua para capas de texto, distintivos sin imagen o logos tipográficos; recorre el vector (textShadowOffsetX, textShadowOffsetY) con textShadowColor y textShadowOpacity.").optional(),
  shapeShadowColor: hex.describe("Color hexadecimal de la sombra corta de una foto, un distintivo o una forma. Si se omite, la sombra queda negra.").optional(),
  shadowStyle: z.enum(shadowStyles)
    .describe("Estilo de sombra para texto, fotos, distintivos y formas: soft (difuminada, defecto), hard (dura cómic) o halftone (semitono de puntos cómic en placas rectangulares).").optional(),
  handDrawn: z.boolean()
    .describe("Activa un contorno orgánico hecho a mano (determinista por capa) en rectángulos plain, tablas table, globos speechBubble y distintivos plain/badgeSquare sin imagen.").optional(),
  frameCut: number.min(designLimits.frameCut.min).max(designLimits.frameCut.max)
    .describe("Redondeo o bisel proporcional de las esquinas (1 a 50 % del lado más corto) en fotos, rectángulos gráficos plain, barras de progreso, códigos QR (acotado al 30 %) y distintivos plain.").optional(),
  cornerRadius: number.min(cornerRadiusLimits.min).max(cornerRadiusLimits.max)
    .describe("Radio fijo de esquina en píxeles del diseño (0 a 400 px, acotado a la mitad del lado más corto) para rectángulos plain, tablas table, distintivos plain sin imagen (no en badgeSquare) y fotos con marco photoRounded. Cuando se indica, manda sobre frameCut.").optional(),
  // El reflejo conserva el interruptor booleano en la capa y guarda aquí su opacidad y altura proporcionales.
  reflectionOpacity: number.min(reflectionOpacityLimits.min).max(reflectionOpacityLimits.max)
    .describe("Opacidad inicial del reflejo de una foto, de 0.05 a 0.8 (defecto 0.22).").optional(),
  reflectionHeight: number.min(reflectionHeightLimits.min).max(reflectionHeightLimits.max)
    .describe("Fracción del alto de caja reservada al reflejo de una foto, de 0.1 a 0.5 (defecto 0.22).").optional(),
  // El velo y el acabado fotográfico dan contraste o tono a una foto sin añadir capas adicionales.
  photoOverlayColor: hex.describe("Color hexadecimal del velo semitransparente sobre una foto.").optional(),
  photoOverlayOpacity: number.min(photoOverlayLimits.min).max(photoOverlayLimits.max)
    .describe("Opacidad del velo de color sobre una foto, de 0 (apagado) a 1.").optional(),
  photoFilter: z.enum(photoFilters)
    .describe("Acabado de color en una foto: none, bw, warm, cool, contrast, warmFilm, pastelInstant, editorialMatte, duotone o risograph (semitono rotado con tinta en photoOverlayColor, papel en endColor, density 3..60 y angle 0..360°).").optional(),
  photoFilterIntensity: number.min(photoFilterIntensityLimits.min).max(photoFilterIntensityLimits.max)
    .describe("Intensidad del acabado photoFilter en una foto, de 0 (apagado) a 1 (efecto completo, defecto 1).").optional(),
  photoBrightness: number.min(photoToneLimits.min).max(photoToneLimits.max)
    .describe("Ajuste de brillo de una foto en porcentaje relativo, de -100 a 100 (0 conserva el original).").optional(),
  photoContrast: number.min(photoToneLimits.min).max(photoToneLimits.max)
    .describe("Ajuste de contraste de una foto en porcentaje relativo, de -100 a 100 (0 conserva el original).").optional(),
  photoSaturation: number.min(photoToneLimits.min).max(photoToneLimits.max)
    .describe("Ajuste de saturación de una foto en porcentaje relativo, de -100 a 100 (0 conserva el original; -100 desatura a grises).").optional(),
  // Desvanecimiento suave del canal alfa en un borde o viñeta radial para fundir una foto con cualquier fondo.
  photoFadeSide: z.enum(photoFadeSides)
    .describe("Dirección del desvanecimiento suave de bordes en una foto: none, bottom, top, left, right o radial.").optional(),
  photoFadeAmount: number.min(photoFadeLimits.min).max(photoFadeLimits.max)
    .describe("Profundidad del desvanecimiento alfa de una foto en porcentaje (0 a 100 %, defecto 45).").optional(),
  // Viñeteado fotográfico suave hacia las esquinas dentro del marco o silueta de la foto (0 apagado, 1 máximo).
  photoVignette: number.min(photoVignetteLimits.min).max(photoVignetteLimits.max)
    .describe("Intensidad del viñeteado fotográfico suave hacia las esquinas en una foto, de 0 (apagado) a 1.").optional(),
  // Zonas rectangulares normalizadas (0..1) a mantener visibles sin recortes ni capas encima.
  photoKeepZones: photoKeepZonesSchema
    .describe("Zonas protegidas normalizadas (0..1 sobre la foto original) como rostros o texto real; qroma_medir avisa PHOTO_ZONE_CROPPED o PHOTO_ZONE_COVERED si se pierden o se tapan.")
    .optional(),
  // El borde tipo sticker rodea la silueta real de una foto recortada o su marco geométrico en píxeles del anuncio.
  photoStickerWidth: number.min(photoStickerLimits.min).max(photoStickerLimits.max)
    .describe("Grosor del borde tipo sticker en píxeles del anuncio para una foto, de 0 (apagado) a 40.").optional(),
  photoStickerColor: hex.describe("Color hexadecimal del borde tipo sticker de una foto (defecto #ffffff).").optional(),
  // Color interior opcional de la ventana en marcos decorativos (photoPolaroid / photoFilm) para contrastar recortes transparentes.
  photoWindowColor: hex
    .describe("Color hexadecimal del fondo interior de la ventana en marcos photoPolaroid y photoFilm (detrás de recortes transparentes), independiente de trackColor.")
    .optional(),
  // La sombra de silueta proyecta el contorno real de una foto PNG recortada o enmarcada con color, difuminado y desplazamiento.
  photoShadowOpacity: number.min(photoShadowLimits.opacity.min).max(photoShadowLimits.opacity.max)
    .describe("Opacidad de la sombra proyectada de silueta en una foto, de 0 (apagada) a 1.").optional(),
  photoShadowColor: hex.describe("Color hexadecimal de la sombra de silueta de una foto (defecto #000000).").optional(),
  photoShadowBlur: number.min(photoShadowLimits.blur.min).max(photoShadowLimits.blur.max)
    .describe("Difuminado de la sombra de silueta de una foto en píxeles del anuncio, de 0 (dura) a 80 (defecto 18).").optional(),
  photoShadowOffsetX: number.min(photoShadowLimits.offset.min).max(photoShadowLimits.offset.max)
    .describe("Desplazamiento horizontal de la sombra de silueta en píxeles del anuncio, de -80 a 80 (defecto 0).").optional(),
  photoShadowOffsetY: number.min(photoShadowLimits.offset.min).max(photoShadowLimits.offset.max)
    .describe("Desplazamiento vertical de la sombra de silueta en píxeles del anuncio, de -80 a 80 (defecto 12).").optional(),
  // El desenfoque gaussiano suaviza formas gráficas o fotos para crear halos ambientales, fondos tipo aurora o profundidad de campo.
  blur: number.min(shapeBlurLimits.min).max(shapeBlurLimits.max)
    .describe("Radio de desenfoque gaussiano en píxeles del anuncio para formas gráficas sin imagen o fotos, de 0 (apagado) a 120.").optional(),
  // El vidrio esmerilado desenfoca las capas dibujadas detrás de una tarjeta, globo, forma rellena o distintivo translúcido.
  backdropBlur: number.min(backdropBlurLimits.min).max(backdropBlurLimits.max)
    .describe("Radio de desenfoque del fondo (vidrio esmerilado / glassmorphism) en píxeles del anuncio, de 0 (apagado) a 60.").optional(),
  // Datos numéricos y opciones visuales para las gráficas paramétricas barChart, sparkline y donutChart.
  chartValues: z.array(number.min(chartLimits.minValue).max(chartLimits.maxValue))
    .min(chartLimits.minItems)
    .max(chartLimits.maxItems)
    .describe("Serie de 2 a 12 valores numéricos (>= 0) para gráficas paramétricas barChart, sparkline y donutChart.")
    .optional(),
  chartSeries: chartSeriesSchema
    .describe("Series múltiples absolutas (2 a 6 objetos { label, values, color? }) para groupedBar y multiLine.")
    .optional(),
  chartColors: z.array(hex)
    .min(1)
    .max(chartLimits.maxItems)
    .describe("Colores hex individuales por dato (1 a 12) para barras, sectores o nodos en barChart, donutChart y sparkline.")
    .optional(),
  chartLabels: z.array(z.string().max(chartLabelMaxLength))
    .min(1)
    .max(chartLimits.maxItems)
    .describe(`Etiquetas opcionales (1 a 12 textos de hasta ${chartLabelMaxLength} caracteres) por dato en gráficas paramétricas.`)
    .optional(),
  chartValueLabels: z.array(z.string().max(chartLabelMaxLength))
    .min(1)
    .max(chartLimits.maxItems)
    .describe(`Textos personalizados opcionales (1 a 12 de hasta ${chartLabelMaxLength} caracteres, ej. '2 meses') para reemplazar la cifra visible en barChart, sparkline y funnelChart sin cambiar la escala numérica.`)
    .optional(),
  chartShowValues: z.boolean()
    .describe("Muestra los valores numéricos (o porcentajes en donutChart) directamente sobre la gráfica (defecto false).")
    .optional(),
  chartShowGrid: z.boolean()
    .describe("En barChart (vertical u horizontal), dibuja líneas guía discretas al 25 %, 50 %, 75 % y 100 % detrás de las barras (defecto false).")
    .optional(),
  chartShowGridLabels: z.boolean()
    .describe("En barChart (vertical u horizontal), muestra números de escala junto a las líneas guía al 25 %, 50 %, 75 % y 100 % respetando chartFormat/chartDecimals/prefijo/sufijo (defecto false).")
    .optional(),
  chartLabelColor: hex
    .describe("Color hexadecimal para las etiquetas y valores mostrados en una gráfica paramétrica.")
    .optional(),
  chartFontSize: number.min(chartFontSizeLimits.min).max(chartFontSizeLimits.max)
    .describe("Tamaño en píxeles del anuncio (8 a 64) para etiquetas y valores de una gráfica paramétrica. Si se omite, se calcula automáticamente según la caja.")
    .optional(),
  chartFormat: z.enum(chartFormats)
    .describe("Formato numérico de los valores mostrados en barChart y sparkline: number (defecto), percent (agrega %) o currency (agrega $).")
    .optional(),
  chartScale: z.enum(chartScales)
    .describe("Escala de dibujo en barChart, sparkline, groupedBar y multiLine: linear (defecto) o log (log10(1+x), útil para órdenes de magnitud).")
    .optional(),
  chartMin: number.min(chartLimits.minValue).max(chartLimits.maxValue)
    .describe("Límite inferior explícito del eje Y en gráficas de líneas (sparkline y multiLine). No aplica a gráficas de barras.")
    .optional(),
  chartMax: number.min(chartLimits.minValue).max(chartLimits.maxValue)
    .describe("Límite superior explícito del eje en gráficas de barras (barChart). Debe ser mayor o igual al dato más alto.")
    .optional(),
  chartTickStep: number.min(chartTickStepLimits.min).max(chartTickStepLimits.max)
    .describe("Paso explícito opcional entre marcas del eje lineal en barChart, groupedBar y multiLine (ej. 100 o 200).")
    .optional(),
  chartValueMode: z.enum(chartValueModes)
    .describe("En stackedBar, elige qué texto muestran los segmentos: percent (porcentaje, defecto), value (valor numérico real) o both (valor y porcentaje).")
    .optional(),
  chartPercentSpace: z.boolean()
    .describe("Cuando se muestran porcentajes (chartFormat percent en barChart/sparkline o porcentajes en donutChart), antepone un espacio inseparable antes de % (ej. '40 %' en estilo editorial español).").optional(),
  chartDecimals: number.int().min(chartDecimalsLimits.min).max(chartDecimalsLimits.max)
    .describe("Cantidad fija de decimales (0, 1 o 2) al mostrar valores o porcentajes en barChart, sparkline, donutChart y stackedBar. Si se omite, formatea automáticamente.")
    .optional(),
  chartCompact: z.boolean()
    .describe("Abrevia miles y millones como 1k/1M (defecto true). En false muestra separador de miles completo (ej. '1,000.0' junto a '620.0').")
    .optional(),
  chartPrefix: z.string().max(chartAffixMaxLength)
    .describe("Prefijo corto opcional (hasta 8 caracteres, ej. '+' o '~') antes de cada valor mostrado en barChart y sparkline.")
    .optional(),
  chartSuffix: z.string().max(chartAffixMaxLength)
    .describe("Sufijo corto opcional (hasta 8 caracteres, ej. ' °C' o ' pts') después de cada valor mostrado en barChart y sparkline.")
    .optional(),
  chartRefValue: number.min(chartLimits.minValue).max(chartLimits.maxValue)
    .describe("Valor numérico de una línea horizontal de referencia opcional (umbral/meta) en barChart y sparkline.")
    .optional(),
  chartRefLabel: z.string().max(chartRefLabelMaxLength)
    .describe("Etiqueta corta opcional (hasta 32 caracteres, ej. 'Límite +1.5 °C') para la línea de referencia en barChart y sparkline.")
    .optional(),
  chartRefColor: hex
    .describe("Color hexadecimal de la línea de referencia horizontal en barChart y sparkline (defecto #dc2626).")
    .optional(),
  chartShowArea: z.boolean()
    .describe("Muestra relleno de área suave bajo la curva en sparkline (defecto true).").optional(),
  chartShowDots: z.boolean()
    .describe("Muestra nodos circulares en cada dato de sparkline (defecto true).").optional(),
  chartSmooth: z.boolean()
    .describe("Traza curva suave Bézier en sparkline (true, defecto) o segmentos rectos (false).").optional(),
  chartShowPeaks: z.boolean()
    .describe("En sparkline, muestra pastillas automáticas destacando el pico máximo y el mínimo global (ignorado si chartShowValues está activo).").optional(),
  chartOrientation: z.enum(chartOrientations)
    .describe("Orientación de una gráfica de barras barChart: vertical (columnas, defecto) o horizontal (ranking de arriba hacia abajo).").optional(),
  chartCenterText: z.string().max(donutCenterTextMaxLength)
    .describe("Texto principal centrado dentro del agujero de una gráfica donutChart (hasta 24 caracteres, ej. '67 %').").optional(),
  chartCenterSubtext: z.string().max(donutCenterSubtextMaxLength)
    .describe("Subtítulo corto debajo de chartCenterText en el centro de donutChart (hasta 32 caracteres, ej. 'del día').").optional(),
  patternFill: z.boolean()
    .describe("En barChart (vertical u horizontal), superpone un rayado diagonal sutil sobre la barra destacada (o toda la serie si no hay chartHighlightIndex).").optional(),
  chartHighlightIndex: number.int().min(0).max(chartLimits.maxItems - 1)
    .describe("Índice base cero (0 a 11) de la barra, punto o sector destacado con design.endColor en barChart, sparkline o donutChart.").optional(),
  chartShowLegend: z.boolean()
    .describe("Muestra u oculta la leyenda horizontal compacta debajo de donutChart (defecto false) y stackedBar (defecto true cuando hay chartLabels).").optional(),
  stackedRows: stackedRowsSchema
    .describe("En stackedBar, dibuja varias filas comparativas 100 % apiladas (2 a 8 objetos { label, values }) compartiendo chartColors y una sola leyenda.").optional(),
  chartCallouts: chartCalloutsSchema
    .describe("Anotaciones nativas (1..6 objetos { index, label, seriesIndex?, color?, side? }) ancladas a puntos reales en barChart, sparkline y multiLine.").optional(),
  chartLegendColor: hex
    .describe("Color hexadecimal independiente para el texto de la leyenda exterior en donutChart, stackedBar y pictogramChart (hereda chartLabelColor si se omite).").optional(),
  chartFootnote: z.string().trim().max(120)
    .describe("Nota al pie o fuente editorial discreta (hasta 120 caracteres) debajo de cualquier gráfica de datos sin imagen.").optional(),
  chartXTitle: z.string().trim().max(60)
    .describe("Título opcional del eje X (hasta 60 caracteres) en gráficas de ejes (barChart, groupedBar, sparkline, multiLine, dumbbellChart).").optional(),
  chartYTitle: z.string().trim().max(60)
    .describe("Título opcional del eje Y rotado verticalmente (hasta 60 caracteres) en gráficas de ejes.").optional(),
  chartXValues: z.array(number)
    .min(chartLimits.minItems)
    .max(chartLimits.maxItems)
    .describe("Valores numéricos estrictamente crecientes para el eje X proporcional en sparkline (ej. [2004, 2012, 2026]).").optional(),
  pictogramShape: z.enum(pictogramShapes)
    .describe("Figura repetida en pictogramChart: person (defecto), circle, square o star.").optional(),
  timelineItems: z.array(timelineItemSchema)
    .min(timelineLimits.minItems, `Indica al menos ${timelineLimits.minItems} hitos en timelineItems.`)
    .max(timelineLimits.maxItems, `Usa como máximo ${timelineLimits.maxItems} hitos en timelineItems.`)
    .describe("Lista de 2 a 6 hitos ({ date, title, detail?, color? }) para la forma timeline.").optional(),
  timelineOrientation: z.enum(timelineOrientations)
    .describe("Orientación de una línea de tiempo timeline: horizontal (defecto) o vertical.").optional(),
  timelineLayout: z.enum(timelineLayouts)
    .describe("Disposición en timeline horizontal: single (todos abajo, defecto) o alternate (alterna arriba y abajo para dar doble ancho de lectura).").optional(),
  timelineNumbered: z.boolean()
    .describe("En timeline, amplía los nodos circulares y muestra su número de paso (1, 2, 3…) con contraste automático.").optional(),
  accentBarSide: z.enum(accentBarSides)
    .describe("Borde de la franja de acento en tarjetas rectangulares plain sin imagen: top, left, right o bottom.").optional(),
  accentBarWidth: number.min(accentBarLimits.min).max(accentBarLimits.max)
    .describe("Grosor en píxeles (1 a 32, defecto 4) de la franja de acento en tarjetas plain.").optional(),
  accentBarColor: hex
    .describe("Color hexadecimal de la franja de acento en tarjetas plain (hereda badgeBorderColor o ink si se omite).").optional(),
  accentBarEndColor: hex
    .describe("Color final hexadecimal opcional para dibujar un degradado lineal a lo largo de la franja de acento en tarjetas plain.").optional(),
  tableData: tableDataSchema
    .describe("Datos y estilo de columna ({ headers, rows, columnWidths?, columnAligns?, zebra?, headerInk? }) para la tabla nativa style \"table\".").optional(),
  // Los globos de diálogo, pensamiento y grito orientan su cola por lado y posición porcentual.
  bubbleTailSide: z.enum(bubbleTailSides)
    .describe("Lado donde sale la cola de un globo: bottom, top, left, right o none.").optional(),
  bubbleTailOffset: number.min(bubbleTailOffsetLimits.min).max(bubbleTailOffsetLimits.max)
    .describe("Posición porcentual de la cola a lo largo del borde del globo, de 15 a 85.").optional(),
  // El arco se guarda en grados horarios desde arriba y el grosor como porcentaje del radio.
  arcStart: number.min(arcLimits.arcStart.min).max(arcLimits.arcStart.max).describe("Inicio en grados. 0 apunta hacia arriba.").optional(),
  arcSweep: number.min(arcLimits.arcSweep.min).max(arcLimits.arcSweep.max).describe("Apertura en grados en sentido horario. 360 cierra el arco.").optional(),
  arcThickness: number.min(arcLimits.arcThickness.min).max(arcLimits.arcThickness.max).describe("Grosor del arco o anillo como porcentaje del radio.").optional(),
  arcArrowheads: z.enum(arcArrowheads).describe("Puntas al inicio, al final o en ambos extremos de un arco abierto.").optional(),
  flip: z.boolean().describe("Voltea horizontalmente una foto, una diagonal dibujada o una forma vectorial sin imagen.").optional(),
  flipY: z.boolean().describe("Voltea verticalmente una foto, una diagonal dibujada o una forma vectorial sin imagen.").optional(),
});
