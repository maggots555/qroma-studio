import { agentCatalog, composeInBrowser, measureInBrowser, measureTextPhrase, type CatalogPart } from "./agentRender";
import { photoCatalogCategories, type PhotoCatalogCategory } from "./photoCatalogFilter";
import { readBrandKit } from "./brandKit";
import { paletteFromBrandColors } from "./paletteAgreement";
import type { ChatMessage, RevisionSuggestion } from "./aiApi";
import type { TemplateDocument } from "./model";
import { encodeAiDesign, describeCanvas } from "./aiWork";
import {
  requestJsonCompletion,
  requestProviderStep,
  type AgentToolCall,
  type AgentToolResult,
  type AgentToolSpec,
  type AgentTurn,
} from "./aiProviders";
import { isLocalEndpoint, type AiSettings } from "./aiSettings";

// Límite de rondas de herramientas por encargo para evitar bucles largos que consuman créditos de la API Key.
const maxAgentTurns = 12;

/** Resultado completo de una ejecución del agente local en el navegador. */
export type LocalAiDesignResult = {
  text: string;
  doc: TemplateDocument | null;
  qroma: string | null;
  preview: string | null;
};

// Herramientas expuestas al LLM en modo BYOK. Ejecutan directamente los módulos locales del editor.
const agentTools: readonly AgentToolSpec[] = [
  {
    name: "qroma_catalogo",
    description:
      "Consulta el catálogo instalado y el Kit de diseño local del usuario (plantillas, fotos, logos, imágenes propias, paleta de colores, formas, fuentes y esquema de receta). Agrupa varias secciones independientes con partes.",
    parameters: {
      type: "object",
      properties: {
        partes: {
          type: "array",
          items: { type: "string", enum: ["plantillas", "fotos", "formas", "fuentes", "esquema"] },
          description: "Lista de 2 a 5 secciones a consultar en una sola llamada.",
        },
        parte: {
          type: "string",
          enum: ["plantillas", "fotos", "formas", "fuentes", "esquema"],
          description: "Una sola sección del catálogo.",
        },
        categoria: {
          type: "string",
          enum: [...photoCatalogCategories],
          description: "Filtra la sección fotos por familia para recibir menos elementos.",
        },
        buscar: {
          type: "string",
          description: "Filtra la sección fotos por palabras clave en id, etiqueta y, en garabatos y memes, también por emoción/tema o dirección visual (izquierda, derecha, frente; sin acentos ni mayúsculas). Acepta varias búsquedas separadas por coma o | (ej. 'orgullo, dinero, calma frente'), combinable con categoria.",
        },
        limite: {
          type: "number",
          description: "Recorta resultados de fotos (1 a 100) reportando total y truncated si hay más.",
        },
        operaciones: {
          type: "array",
          items: { type: "string" },
          description: "Filtra esquema a solo las operaciones indicadas (ej. ['fit-container', 'connect']).",
        },
        compacto: {
          type: "boolean",
          description: "true para recibir un JSON compacto en fotos, formas y esquema (no combinar con id, recurso ni recursos).",
        },
        id: {
          type: "string",
          description: "ID exacto de una plantilla para ver todas sus capas, grupos y márgenes.",
        },
        recurso: {
          type: "string",
          description: "ID de una foto, imagen del Kit de diseño o forma para leer su ficha de dimensiones, encuadre y dominantColors.",
        },
        recursos: {
          type: "array",
          items: { type: "string" },
          description: "Lista de 2 a 8 IDs distintos para leer sus fichas juntas. Con vistaPrevia: true devuelve una sola hoja de contacto PNG etiquetada.",
        },
        vistaPrevia: {
          type: "boolean",
          description: "true con recurso (miniatura) o con recursos (hoja de contacto PNG etiquetada con cada id).",
        },
      },
    },
  },
  {
    name: "qroma_frase",
    description: "Mide el ancho y alto de una frase suelta en píxeles antes de colocarla en el anuncio.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "Texto exacto a medir." },
        font: { type: "string", description: "Familia tipográfica del catálogo." },
        fontSize: { type: "number", description: "Tamaño en píxeles." },
        bold: { type: "boolean", description: "true para negrita." },
        italic: { type: "boolean", description: "true para cursiva (solo familias compatibles)." },
        width: { type: "number", description: "Ancho máximo de la caja en píxeles (opcional)." },
      },
      required: ["text", "font", "fontSize"],
    },
  },
  {
    name: "qroma_medir",
    description:
      "Aplica una receta en memoria y devuelve cajas (incluido opaqueBounds en recortes transparentes y photo con resolución/recorte/dominantColors), renglones, avisos (TEXT_SHRUNK, TEXT_CLIPPED, WORD_BROKEN, HIGHLIGHT_SPLIT, ORPHAN_WORD, DETACHED_UNIT, UNBALANCED_LINES, LINE_GLYPH_COLLISION, WRONG_PAINT_FIELD, UNKNOWN_STYLE, MISSING_GLYPH, CONTAINER_EMPTY_SPACE, BUBBLE_OVERLAP, CONNECTOR_CROSSING, CUTOUT_TEXT_PROXIMITY, CUTOUT_CONTENT_OVERFLOW, DECORATION_OVERLAP, CHART_REF_LABEL_OVERLAP, CHART_REF_LINE_VALUE_OVERLAP, CHART_VALUE_LABEL_OVERLAP, PHOTO_HEAVY_CROP, PHOTO_LOW_RES, LOW_CONTRAST, TEXT_COVERED, OUTSIDE_SAFE_AREA, LOGO_COVERED, CLEAR_LIGHT_ON_DARK, PALETTE_COLOR, PALETTE_FONT) y opcionalmente una miniatura PNG para revisión visual.",
    parameters: {
      type: "object",
      properties: {
        receta: {
          type: "object",
          description:
            "Objeto receta con name, base ({ type: 'blank', width, height, color? }, { type: 'template', id } o { type: 'current' }) y changes (arreglo de operaciones add, edit, remove, move, rotate, style-word, align, distribute, transform-layers, anchor, connect, fit-container, retouch, group, etc.).",
        },
        vistaPrevia: {
          type: "boolean",
          description: "true para adjuntar una miniatura PNG y revisar el resultado visualmente antes de componer.",
        },
        compacto: {
          type: "boolean",
          description: "true para omitir text.words y reducir el JSON conservando avisos, renglones y cajas.",
        },
        soloAvisos: {
          type: "boolean",
          description: "true para devolver solo warnings al inicio, dimensiones, safeArea y layerCount sin el listado de capas.",
        },
        sinPaleta: {
          type: "boolean",
          description: "true para omitir solo PALETTE_COLOR y PALETTE_FONT conservando el resto de avisos.",
        },
      },
      required: ["receta"],
    },
  },
  {
    name: "qroma_componer",
    description:
      "Genera el diseño editable final (.qroma y vista previa) a partir de la receta validada y lo entrega al lienzo del usuario.",
    parameters: {
      type: "object",
      properties: {
        receta: {
          type: "object",
          description: "La misma receta ya medida y corregida con qroma_medir.",
        },
      },
      required: ["receta"],
    },
  },
];

// Instrucciones del agente local en español: orden de trabajo, unidades de model.ts y criterio de medición.
const systemInstructions = `Eres el diseñador asistido de Qroma Studio, un editor gráfico que corre 100 % en el navegador.

REGLAS DE RESPUESTA
- Responde SIEMPRE en español (es-MX).
- NUNCA expliques el esquema JSON, no analices la API ni describas en texto cómo sería un diseño sin aplicarlo primero.
- Tu objetivo es EJECUTAR las herramientas (qroma_medir y qroma_componer) para entregar el anuncio real en el lienzo y, solo al terminar, explicar brevemente qué creaste o ajustaste.

ORDEN DE TRABAJO
1. Si necesitas ver plantillas, fotos, formas o fuentes disponibles, consulta qroma_catalogo agrupando secciones en partes (por ejemplo ["plantillas", "fuentes"]). Para revisar visualmente de 2 a 8 fotos, garabatos o formas de golpe, usa recursos con vistaPrevia: true (devuelve una sola hoja de contacto PNG etiquetada). No pidas "esquema" salvo que necesites una operación avanzada que no aparezca abajo.
2. Si el usuario ya tiene un diseño en el lienzo y pide modificarlo, usa base: { "type": "current" }. Si pide algo desde cero con dimensiones específicas, usa base: { "type": "blank", "width": ..., "height": ..., "color": "#rrggbb" } (blank ya crea la capa "Fondo" con ese color, o #ffffff si se omite; no agregues otro background encima) o parte de una plantilla con base: { "type": "template", "id": "..." }.
3. Antes de entregar, llama SIEMPRE a qroma_medir con vistaPrevia: true.
4. Revisa todos los avisos de qroma_medir (y la vista previa PNG si tu modelo soporta visión):
   - TEXT_SHRUNK / TEXT_CLIPPED: revisa cause ("height", "width" o "wrap"), drawnLines y requestedLines. Si cause es "wrap", usa recommendedSameLinesBox (ensancha sin sumar renglones) o baja fontSize a recommendedFontSize; en los demás casos usa recommendedBox (y si el texto vive en un globo y llega recommendedBubble, agranda también el globo a ese tamaño) o ajusta texto/fontSize.
   - LOW_CONTRAST: cambia ink o el fondo hasta superar el mínimo (3 en títulos grandes ≥24 px o ≥19 px bold, 4.5 en texto normal); si el aviso trae largeTextFontSize, largeTextWithBold o recommendedOpacity, también puedes aplicar ese ajuste directo.
   - TEXT_COVERED / LOGO_COVERED: mueve o reordena las capas para que nada tape el texto ni el logo.
   - OUTSIDE_SAFE_AREA: mete texto, precios y logos dentro de safeArea (usa layoutGrid: 12 columnas y medianil en px devuelto por qroma_medir para alinear columnas y tarjetas).
   - Notas y esquinas fijas: usa notes en la receta o en cada lámina de una serie para guardar notas del orador dentro del .qroma (se exportan a PowerPoint .pptx y qroma_medir estima speakingTime a 130 pal./min; en PDF los qrCode y URLs explícitas quedan clicables), y design.cornerRadius (0..400 px) en rectángulos/distintivos plain sin imagen o fotos photoRounded cuando tarjetas de distintas alturas deban compartir el mismo radio en píxeles.
   - PALETTE_COLOR / PALETTE_FONT (informativo): el acuerdo acepta tintes pastel muy claros, sombras oscuras semánticas, tintes y sombras cercanos de la misma familia; revisa si conviene ajustar un color ajeno o ampliar palette sin pasar de 8 colores ni de 2 fuentes.
   - CONTAINER_EMPTY_SPACE (informativo): una tarjeta o globo tiene mucha más altura vacía que su contenido real (omite tarjetas gemelas igualadas en fila); revisa si conviene ajustar su alto con recommendedHeight o usar fit-container (individual con layer o grupal con containers).
   - BUBBLE_OVERLAP / CONNECTOR_CROSSING (informativos): BUBBLE_OVERLAP avisa cuando la cola o el cuerpo de un globo invade la silueta opaca de un recorte transparente y sugiere suggestedShift (mueve también su texto interior); CONNECTOR_CROSSING avisa si un conector atraviesa una capa intermedia o roza el borde de origen/destino y sugiere puertos alternativos (o pasa avoidObstacles: true en connect).
   - ORPHAN_WORD / DETACHED_UNIT / UNBALANCED_LINES (informativos): ORPHAN_WORD avisa si una palabra corta quedó sola en el último renglón; DETACHED_UNIT avisa si un salto automático partió un número de su símbolo/unidad y entrega suggestion con espacio inseparable (\u00a0); UNBALANCED_LINES avisa si un titular/subtítulo envuelto dejó un último renglón de 2+ palabras demasiado corto (<= 45 % del ancho): activa design.textBalance: true para equilibrar los renglones sin aumentar líneas. Respeta saltos \n explícitos.
   - CLEAR_LIGHT_ON_DARK / WRONG_PAINT_FIELD / UNKNOWN_STYLE / PHOTO_HEAVY_CROP / PHOTO_LOW_RES: no apliques clear-light en fotos con fondo oscuro o transparente (en recortes transparentes usa fit: "contain"); si sale WRONG_PAINT_FIELD, cambia color por ink (o viceversa) según expectedField del estilo gráfico; si sale UNKNOWN_STYLE, cambia kind al expectedKind sugerido (p. ej. brandShield es kind: "logo") o usa un estilo válido de esa familia; PHOTO_HEAVY_CROP y PHOTO_LOW_RES (informativos) avisan si una foto pierde demasiado encuadre (>= 45 %) o se amplía más de 1.5× sobre sus píxeles nativos (revisa layer.photo, que también entrega dominantColors para armonizar la paleta).
5. Cuando el anuncio se vea limpio y equilibrado, llama a qroma_componer con la receta final y responde en 1 o 2 frases en español.

EJEMPLO MÍNIMO DE RECETA
{"name":"Promo","base":{"type":"blank","width":1080,"height":1080},"changes":[{"op":"edit","layer":"Fondo","set":{"color":"#0f172a"}},{"op":"add","kind":"text","name":"Titular","set":{"text":"OFERTA","x":80,"y":120,"width":920,"height":140,"fontSize":96,"ink":"#ffffff","bold":true}}]}

UNIDADES Y REGLAS DE LA RECETA
- x, y, width, height y fontSize son píxeles del anuncio.
- opacity, focusX, focusY, contactShadow y shapeShadow van de 0 a 1.
- blend es multiply, screen u overlay. Si se omite, la capa pinta encima. No lo pongas en el fondo.
- design.textOutlineWidth va de 0 a 64 px del anuncio. design.textShadowColor y design.shapeShadowColor son colores hex. Si se omiten, la sombra queda negra.
- rotation y design.angle van en grados. Por defecto rotation gira desde la esquina superior izquierda; usa pivot: "center" (o top-left, top, top-right, left, right, bottom-left, bottom, bottom-right) en add/edit, la operación rotate (layer, angle, pivot?: "center" por defecto, relative?: boolean), transform-layers (layers: [2+ capas], x?, y?, scale?, angle?, pivot?: "center") para mover/escalar/girar varias capas sin agruparlas, o transform-group/duplicate-group/insert-group (x?, y?, scale?, angle?, pivot?: "center") para girar grupos completos sin desalinearlos.
- photoZoom va de 1 a 8.
- Usa ink para el color del texto o trazos de patrón, y color para rellenos sólidos o iniciales de degradado.
- Recursos y acabados avanzados: código QR vectorial nativo escaneable (graphic con style "qrCode", text para URL/WhatsApp/texto, color para módulos oscuros, design.trackColor para tarjeta/zona de silencio defecto #ffffff, design.frameCut 0..30 %, design.qrDotStyle "square" | "rounded" | "dots" para estilo de módulos y ojos, design.qrLogoAssetId para logo central que activa automáticamente nivel H 30 % con ventana limpia, design.qrLogoShape "rounded" | "circle", design.qrLogoFit "contain" | "cover" y design.qrLogoSize 12..28 % defecto 22 %; qroma_medir reporta ecLevel/dotStyle/logo y avisa QR_LOW_CONTRAST/QR_TOO_SMALL/QR_TRUNCATED/QR_LOGO_TOO_LARGE/QR_DEFAULT_TEXT), fondo aurora multicolor nativo (background con style "backgroundAurora", usando color base, design.middleColor, design.endColor, design.angle 0..360° y design.balance 10..90 % para difusión), sello tipográfico circular 360° (text sin imagen con style "textRing", design.angle 0..360° de inicio, design.textRingUprightBottom: true opcional para leer derecha la mitad inferior de izquierda a derecha, contentBox central para anclar íconos/precios, compatible con style-word, contorno, degradado, sombra desplazada y extrusión 3D), banda tipográfica repetida (text sin imagen con style "textMarquee": repite la frase a lo ancho de la caja y la recorta limpiamente; compatible con contorno, degradado, texto hueco, sombra, extrusión 3D y rotation), fuente manuscrita Caveat (pesos 400 y 700), estrellas de calificación paramétricas (graphic con style "ratingStars", design.segments 1..12 defecto 5, design.progress 0..100 % defecto 90 % = 4.5/5, color relleno y design.trackColor vacías), gráfico spotlight (halo de luz radial con design.balance 10..90), desenfoque gaussiano en formas gráficas sin imagen o fotos (design.blur de 0 a 120 px para halos ambientales, fondos tipo aurora/mesh o profundidad de campo fotográfica), vidrio esmerilado real / glassmorphism (design.backdropBlur de 0 a 60 px en rectángulos plain, globos, formas cerradas rellenas y distintivos plain/badgeSquare sin imagen; desenfoca lo dibujado detrás al 100 % mientras opacity controla la densidad del tinte encima), degradado lineal en texto libre sin imagen (design.gradientFill: true + design.endColor + design.angle de 0..360° que va de ink a endColor en texto recto, con palabras estilizadas o curvo; las palabras con ink propio en style-word conservan su color sólido), texto hueco / solo contorno (design.textHollow: true en capas text o badge sin imagen; dibuja solo el trazo con textOutlineWidth y textOutlineColor o hereda ink en texto recto, style-word o curvo), gráfico speedLines (líneas de velocidad radiales estilo cómic/manga con color, opacity, blend, design.density 3..60 rayos, design.balance 10..90 % claro central y design.angle 0..360°), sombra dura estilo cómic/neo-brutalismo o semitono Ben-Day y extrusión 3D larga en texto (design.shadowStyle: "soft" | "hard" | "halftone" en texto, distintivos, globos y formas con sombra; "halftone" dibuja puntos de semitono escalonados en tarjetas/distintivos rectangulares, desplazamiento configurable en texto con design.textShadowOffsetX y design.textShadowOffsetY de -80 a 80 px, y design.textExtrude: true para bloque 3D continuo en texto recto, style-word, curvo/textRing, distintivos o logos tipográficos), pastilla de resaltado y sombra por palabra, frase o renglón en style-word (aplica tanto a capas text como a distintivos badge sin imagen; elige con index desde 0, con match de una palabra o frase consecutiva + occurrence opcional desde 1, o con line desde 0 para estilizar todo un renglón escrito separado por \n; palabras consecutivas con el mismo highlight se fusionan en una sola pastilla continua; highlight: "#rrggbb" o null; shadowColor: "#rrggbb", "none" para quitar sombra en esa palabra o null para heredar; underline: "solid" | "wavy" | "marker" o null para subrayar; underlineColor: "#rrggbb" o null para color independiente del subrayado/marcador; strike: true | false | null para tachar), texto curvo en arco (design.textCurve de -100 a 100 %; positivos arquean hacia arriba en bóveda, negativos hacia abajo en sonrisa, 0 recto; soporta varios renglones, estilos por palabra, contorno y sombra), texto decorativo de fondo (design.decorative: true en capas text sin imagen para marcas de agua o tipografía monumental detrás de un producto: omite LOW_CONTRAST, TEXT_COVERED y OUTSIDE_SAFE_AREA sin desactivar TEXT_SHRUNK, TEXT_CLIPPED ni MISSING_GLYPH), tarjetas y contenedores con relleno interior (design.padding de 0 a 400 px en distintivos badge y rectángulos gráficos plain sin imagen; en distintivos plain design.frameCut 1..50 % controla esquinas redondeadas y design.verticalAlign "top"|"middle"|"bottom" la alineación vertical, combinable con align y style-word para tarjetas de varios niveles en una sola capa; en rectángulos plain design.padding y design.badgeBorderWidth se descuentan en contentBox y en anchor con place "inside" y fit: true; además qroma_medir reporta innerMargins con top, bottom, left, right y recommendedHeight, y la operación fit-container acepta layer (individual, con layers opcional) o containers (2+ tarjetas gemelas a igualar con match "height"|"width"|"both" y align "top"|"center"|"bottom"), más padding y axis "height"|"both" para envolver el contenido interior con márgenes simétricos), rectángulo gráfico plain con esquinas redondeadas (design.frameCut 1..50 %), borde (design.badgeBorderWidth 0..16 y design.badgeBorderColor), borde orgánico hecho a mano (design.handDrawn: true, determinista por id en plain y distintivos plain/badgeSquare) y caja interior contentBox descontando borde y relleno, recorte de cualquier capa dentro de un marco o máscara tipográfica (clipTo con el nombre exacto o { id } de una capa text —recta, con style-word o curva—, rectángulo plain, círculo, globo o forma rellena, o null para quitarlo; permite rellenar titulares con fotos, tramas o formas blur y respeta esquinas redondeadas, espejo flip/flipY y borde cómic), borde cómic o degradado de vidrio iluminado en fotos, distintivos rellenos, rectángulos plain, globos, stickers de reacción y formas vectoriales rellenas (circle, star, star4, heart, triangle, hexagon, diamond, shield, ribbon, seal, priceTag, ticket, sparkle, arrow, curvedArrow, chevrons, tapeStrip, quoteMarks y trazos hechos a mano handArrow, handCircle con contentBox, handBracket, handSparkles con design.badgeBorderWidth 0..16, design.badgeBorderColor, design.badgeBorderEndColor hex opcional para borde con degradado lineal usando design.angle —45° por defecto— y design.badgeBorderDash), caja interior segura contentBox en formas contenedor (circle, seal, hexagon, diamond, star, heart, triangle, ribbon, priceTag, ticket, tapeStrip, polaroidFrame, blobSoft, blobPebble, blobWave: reportada en qroma_medir y respetada automáticamente por anchor con place "inside", descontando borde y siguiendo flip/flipY; en formas compuestas qroma_medir añade contentZones y anchor acepta zone: "main"|"stub" en ticket y "window"|"caption" en polaroidFrame o fotos photoPolaroid), espejo horizontal y vertical (design.flip y design.flipY en fotos, diagonales dibujadas y formas vectoriales sin imagen como curvedArrow, arrow, priceTag, triangle, stickers de reacción, etc.), grosor de marcos photoCorners/frame/ovalFrame (design.stroke 1..300 %, base 100), boleto ticket con perforación vertical configurable (design.lineDash "solid"|"dashed"|"dotted", design.stroke 1..300 %, design.symbolColor para color propio) y línea divisoria editorial ruleLine (se orienta horizontal o vertical según el lado más largo de la caja; usa color, design.stroke 1..300 % —NO píxeles: 100 % = 25 % del lado corto, mín. 2 px, tope el lado corto; qroma_medir reporta ruleLine.strokeWidth en px— y design.lineDash: "solid" | "dashed" | "dotted"; divider es un separador ornamental con rombo y nodos), línea de cota arquitectónica dimensionLine (horizontal o vertical según la caja; color para topes y flechas, text opcional para medida centrada e ink para la etiqueta), alineación vertical y resaltado por renglón en capas de texto (design.verticalAlign: "top" | "middle" | "bottom", design.textHighlightColor y design.textHighlightOpacity 0..1), velo de color respetando transparencia, borde de tarjeta y sombra corta (design.badgeBorderWidth 0..16, design.badgeBorderColor, design.badgeBorderDash, shapeShadow 0..1, design.shapeShadowColor y design.shadowStyle), borde tipo sticker, sombra proyectada de silueta, desvanecimiento suave de bordes y acabados/tono en fotos (design.photoOverlayColor, design.photoOverlayOpacity 0..1, design.photoFadeSide: "none" | "bottom" | "top" | "left" | "right" | "radial", design.photoFadeAmount 0..100 %, design.photoVignette 0..1 (viñeteado radial suave en esquinas), design.trackColor hex como fondo de papel en marcos fotográficos recortados (photoRound, photoOval, photoRounded, photoChamfer, photoArch, photoStamp, photoTorn, photoBlob; útil con recortes PNG transparentes), marcos creativos y físicos de foto (plain, photoRound, photoOval, photoRounded, photoChamfer, photoArch, photoStamp estampilla postal, photoTorn papel rasgado, photoBlob mancha orgánica, photoPolaroid instantánea con barbilla y zonas window/caption, photoFilm celuloide 35 mm con perforaciones transparentes), design.photoStickerWidth 0..40, design.photoStickerColor, design.photoShadowOpacity 0..1, design.photoShadowColor hex, design.photoShadowBlur 0..80 px, design.photoShadowOffsetX -80..80 px, design.photoShadowOffsetY -80..80 px, design.photoFilter: "none" | "bw" | "warm" | "cool" | "contrast" | "duotone" | "risograph" —en duotone usa photoOverlayColor para sombras y endColor para luces; en risograph aplica trama de semitono rotada con tinta en photoOverlayColor, papel en endColor, design.density 3..60 y design.angle 0..360°—, design.photoFilterIntensity 0..1, design.photoBrightness -100..100, design.photoContrast -100..100 y design.photoSaturation -100..100), fuentes display de impacto/cómic (Anton y Bangers), globos paramétricos (speechBubble, thoughtBubble, shoutBubble con cola direccional marcada usando design.bubbleTailSide: "bottom" | "top" | "left" | "right" | "none", design.bubbleTailOffset 15..85 y caja segura contentBox en qroma_medir que anchor con place "inside" respeta automáticamente —en shoutBubble, por los picos y la cola, el área interior útil es ~57 % de ancho × 41–52 % de alto—; agrega fit: true junto a side "center" y place "inside" en anchor para ajustar también width y height al interior descontando gap), stickers de reacción (fireIcon, warningSign, questionMark, exclamationMark, crossMark, checkMark, boltComic, sweatDrop), íconos y gráficas de naturaleza e infografía (leafIcon, globeIcon, planetIcon, cometIcon, waterDrop, sunIcon, recycleIcon, sproutIcon, barChartIcon, trendUpIcon, barra de progreso paramétrica progressBar con design.progress 0..100, design.segments 1..12 para modo continuo o segmentado estilo historias, design.activeSegmentColor hex opcional para destacar el segmento activo, design.trackColor hex y design.frameCut 0..50, gráficas paramétricas con datos reales barChart, sparkline, donutChart, stackedBar (barra apilada 100 % horizontal/vertical) y pictogramChart (matriz de 4..50 íconos con design.density y design.pictogramShape: "person"|"circle"|"square"|"star") y funnelChart (embudo proporcional con retención ↓ % entre etapas) usando design.chartValues de 2 a 12 números >= 0, design.chartOrientation ("vertical" | "horizontal" para rankings en barChart y stackedBar), design.patternFill (true para rayado diagonal estilo póster en barChart), design.chartColors (1 a 12 hex individuales por barra, sector o punto), design.chartLabels (1 a 12 etiquetas cortas de hasta 24 caracteres), design.chartShowValues (true para dibujar cifras o porcentajes exactos al 100 % en donutChart/stackedBar/pictogramChart), design.chartShowLegend (true en donutChart; false para ocultarla en stackedBar), design.stackedRows (2..8 filas { label, values } en stackedBar horizontal comparativa con leyenda compartida), design.chartSeries (2..6 series { label, values, color? } en groupedBar y multiLine para comparativas absolutas), design.chartXValues (serie estrictamente creciente de igual longitud que chartValues en sparkline para eje X proporcional), design.chartShowPeaks (true en sparkline para destacar máximo y mínimo con pastillas), design.chartCenterText/chartCenterSubtext (dato central dentro del anillo en donutChart), design.chartFormat ("number" | "percent" | "currency" en barChart y sparkline), design.chartScale ("linear" | "log" en barChart, sparkline, groupedBar y multiLine), design.chartMin (límite inferior explícito del eje Y <= menor dato en sparkline y multiLine), design.chartMax (límite superior explícito del eje >= mayor dato en barChart), design.chartValueMode ("percent" | "value" | "both" en stackedBar), design.chartValueLabels (textos de valor personalizados 1..12, ej. "2 meses", en barChart/sparkline), design.chartPercentSpace (true para espacio inseparable '40 %' en porcentajes de las gráficas), design.chartDecimals (0..2 opcional en barChart, sparkline, donutChart y stackedBar), design.chartPrefix/chartSuffix (hasta 8 caracteres, ej. "+" y " °C"), design.chartRefValue/chartRefLabel/chartRefColor (línea horizontal de referencia opcional en barChart y sparkline), design.chartCallouts (1..6 anotaciones {index, label, seriesIndex?, color?, side?} ancladas al dato real en barChart, sparkline y multiLine), design.chartFontSize (8..64 px opcional), design.chartLabelColor hex, design.chartLegendColor hex (color independiente de la leyenda exterior en donutChart, stackedBar y pictogramChart), design.chartHighlightIndex 0..11 con design.endColor, design.trackColor para pistas/guías, design.frameCut en barChart/stackedBar, design.chartShowArea/chartShowDots/chartSmooth/stroke en sparkline y design.arcThickness 8..80 % + design.angle 0..360° en donutChart; línea de tiempo paramétrica timeline (design.timelineOrientation: "horizontal"|"vertical", design.timelineLayout: "single"|"alternate", design.timelineNumbered: true para nodos numerados 1..6 con contraste automático, design.timelineItems de 2 a 6 hitos {date, title, detail?, color?}, design.trackColor para línea guía, design.chartLabelColor y design.chartFontSize; qroma_medir emite TIMELINE_TIGHT si los hitos quedan apretados), tabla nativa editable table (design.tableData {headers: 2..8, rows: 1..12, columnWidths?, columnAligns?, columnBold?, columnFonts?, badges?: [{match, color, ink?}], cellStyles?: [{row, col, color?, ink?, bold?}], zebra?, autoRowHeight?, verticalAlign?, headerInk?}, color para encabezado, design.endColor para fondo de filas, design.trackColor para líneas, design.chartLabelColor y design.chartFontSize para texto, design.cornerRadius en px; qroma_medir emite TABLE_TIGHT incluyendo celdas truncadas), y formas orgánicas blobSoft, blobPebble, blobWave; todos compatibles con degradado design.gradientFill + design.endColor + design.angle y borde cómic badgeBorderWidth/badgeBorderColor/badgeBorderDash: "solid" | "dashed" | "dotted"), formas editoriales, conceptuales y de eventos (arch arco arquitectónico con contentBox, quoteMarks, star, star4, heart, compassIcon, hourglassIcon, scaleIcon, eyeIcon, lightbulbIcon, brainIcon, keyIcon, polaroidFrame, tapeStrip, calendarIcon, megaphoneIcon, musicNote, micIcon, cameraIcon, coffeeIcon, bookIcon, arrowThin), tramas vectoriales (patPolka, patHalftone con design.angle 0..360°, patStripes, patNotebook, patWaves, patCrosses, patGrain grano de papel determinista y patPaperFiber fibra editorial sutil con ink, design.density y design.stroke), reflejo ajustable (reflection: true + design.reflectionOpacity 0.05..0.8 y design.reflectionHeight 0.1..0.5), desplazamiento fino, montaje sobre el borde y ajuste de ancho en anchor (place "outside" | "inside" | "edge": edge centra la capa justo sobre el borde elegido usando la silueta visible real (opaqueBounds) en recortes transparentes —ideal para cintas adhesivas, sellos o etiquetas— y tanto outside como edge admiten gap negativo para acercar o traslapar mientras inside exige gap >= 0; gap es opcional con defecto 0; word, match + occurrence opcional o line para apuntar a una palabra, frase consecutiva o renglón escrito de un texto, fitWidth: true para igualar el ancho exacto de la referencia conservando la altura —ideal para subrayados underline y resaltadores highlighter—, matchRotation: true para heredar el giro de la referencia y calcular el anclaje en su marco inclinado —ideal para pies de Polaroid, notas y cintas— y offsetX/offsetY en píxeles tras anclar) y conectores con codo, curva suave, estilo, borde automático, llamadas interiores y separación exterior (en set.connector, start y end son proporciones 0..1 de la caja, NO píxeles; usa connector.route: "straight" | "elbow" | "chamfer" | "curve" | "bracket", connector.bracketOffset (-400..400 px, defecto 64, para lazo en U en route "bracket": en horizontal positivo baja/negativo sube; en vertical positivo derecha/negativo izquierda), connector.bend 0.1..0.9, connector.curve -1..1 en route "curve" donde 0 traza S tangente y distinto de 0 arquea para arcos o curvas exponenciales, connector.dash: "solid" | "dashed" | "dotted", startCap/endCap: "none" | "dot" | "arrow" | "target" (mira circular concéntrica para hardware/blueprint), connector.outlineWidth 0..16 px + connector.outlineColor hex para borde tipo cómic, connector.cornerRadius 0..60 px para codos elbow/chamfer/bracket suavizados, etiqueta integrada opcional con text (pastilla centrada sobre la trayectoria, fontSize y design.trackColor opcionales; emite CONNECTOR_LABEL_TIGHT si invade una caja), y operación connect para colocar extremos en píxeles sin to o fijarlos con to, side: "auto" | "top" | "right" | "bottom" | "left" | "center", proporciones interiores x/y (0.01..0.99) para callouts dentro de fotos o formas que no generan CONNECTOR_CROSSING y permanecen fijos con avoidObstacles: true, gap 0..200 px opcional y avoidObstacles: true opcional para elegir automáticamente los puertos de borde con mayor despeje libre sin cruzar cajas vecinas; en modo auto el extremo elige y actualiza dinámicamente el borde orientado al otro extremo).
- En add indica kind, name y set; puedes pasar before o after (nombre exacto o { "id": "..." } de una capa existente) para insertar la capa justo detrás o delante de otra sin usar move después. En edit indica layer (nombre exacto o { "id": "..." }) y set (sin kind); set.design y set.connector se combinan de forma parcial con los valores actuales de la capa, así que basta enviar solo el campo que cambia.
- Un cartel, una invitación, un flyer de evento, una historia, una cita o un meme también es un encargo válido, no solo un anuncio.
- palette va al mismo nivel que name y base, no dentro de changes. Lleva de 2 a 8 colores hex (prefiere 3 a 5 principales y reserva los extra para neutros o pasteles de apoyo) y 1 a 3 fuentes. null lo quita. Si se omite, se conserva. Si lo fijas, color, ink, contorno y sombra salen de esos colores y el texto usa solo esas fuentes.
- Si el encargo habla de su marca, su logo o su Kit de diseño, y no pide un cartel, una invitación, un evento, una cita, un meme ni otra paleta, fija palette con el objeto acuerdo del Kit de diseño y agrega el logo principal como capa logo con assetId igual a logoPrincipal. No inventes otro logo ni lo pongas si logoPrincipal es null.
- Si el encargo es un cartel, una invitación, un evento, una historia, una cita o un meme, o nombra otros colores, no impongas el kit ni el logo.
- No inventes assetId que no existan en el catálogo, el Kit de diseño o el lienzo actual.`;

/** Describe la etapa actual en español para la animación del lienzo y el indicador del chat. */
function phaseForTool(name: string): { phase: string; detail: string } {
  if (name === "qroma_catalogo") return { phase: "viendo el catálogo", detail: "Consultando catálogo y Kit de diseño" };
  if (name === "qroma_frase") return { phase: "midiendo", detail: "Midiendo tipografía del titular" };
  if (name === "qroma_medir") return { phase: "midiendo", detail: "Midiendo cajas, contraste y vista previa" };
  if (name === "qroma_componer") return { phase: "dibujando", detail: "Componiendo el anuncio final en el lienzo" };
  return { phase: "pensando", detail: `Ejecutando ${name}` };
}

/**
 * Ejecuta el bucle completo de diseño asistido directamente en el navegador usando la API Key del usuario.
 * No requiere servidor: las herramientas llaman al mismo motor de composición y medición del editor.
 */
export async function runLocalAiDesign({
  settings,
  prompt,
  history,
  source,
  continueFromCanvas,
  signal,
  onPhase,
}: {
  settings: AiSettings;
  prompt: string;
  history: readonly ChatMessage[];
  source: TemplateDocument;
  continueFromCanvas: boolean;
  signal: AbortSignal;
  onPhase: (phase: string, detail?: string) => void;
}): Promise<LocalAiDesignResult> {
  onPhase("preparando el diseño", "Preparando lienzo y Kit de diseño");
  const kit = await readBrandKit();
  signal.throwIfAborted();

  // Conserva los últimos turnos de la conversación para mantener contexto sin inflar tokens.
  const turns: AgentTurn[] = history
    .slice(-8)
    .filter((entry) => entry.text.trim())
    .map((entry) => entry.role === "user"
      ? { role: "user", text: entry.text }
      : { role: "assistant", text: entry.text, toolCalls: [] });

  const canvasSummary = describeCanvas(source);
  const brandSummary = {
    name: kit.name,
    colors: kit.colors.map(({ label, hex }) => ({ label, hex })),
    logos: kit.logos.map(({ id, label, width, height }) => ({ id, label, width, height })),
    photos: kit.photos.map(({ id, label, width, height }) => ({ id, label, width, height })),
    snippets: kit.snippets.map(({ label, text }) => ({ label, text })),
    // El objeto ya cabe en la receta. La IA lo copia cuando el encargo es de marca.
    acuerdo: paletteFromBrandColors(kit.colors.map(({ hex }) => hex)),
    logoPrincipal: kit.logos[0]?.id ?? null,
  };
  const contextNote = [
    `Encargo del usuario:\n${prompt}`,
    `Lienzo actual (${source.width}×${source.height} px, ${continueFromCanvas ? "el usuario pidió continuar sobre este lienzo" : "puedes continuar con base.type='current' o crear uno nuevo según el encargo"}):`,
    JSON.stringify(canvasSummary),
    `Kit de diseño local disponible:\n${JSON.stringify(brandSummary)}`,
  ].join("\n\n");

  turns.push({ role: "user", text: contextNote });

  let composed: { doc: TemplateDocument; qroma: string; preview: string } | null = null;
  let finalText = "";
  let usedAnyTool = false;
  let nudgedForCompose = false;

  const localServer = settings.provider === "openai-compatible" && isLocalEndpoint(settings.baseUrl);
  // En servidores locales evita pedir "esquema" o secciones pesadas innecesarias para no desbordar ventanas de 4k-8k tokens.
  const activeInstructions = localServer
    ? `${systemInstructions}\n\nOPTIMIZACIÓN PARA MODELO LOCAL\n- NO pidas "esquema" en qroma_catalogo: usa el ejemplo de receta de arriba para no llenar tu ventana de contexto.\n- Solo pide "fotos" si el encargo requiere una foto del catálogo; si ya conoces los datos o trabajas sobre el lienzo actual, pasa directo a qroma_medir.\n- Si qroma_medir devuelve cero avisos críticos, llama de inmediato a qroma_componer y responde en 1 o 2 frases en español.`
    : systemInstructions;

  for (let stepIndex = 0; stepIndex < maxAgentTurns; stepIndex++) {
    signal.throwIfAborted();
    onPhase("pensando", stepIndex === 0 ? "Analizando el encargo" : "Revisando resultados y ajustando diseño");
    const step = await requestProviderStep(
      settings,
      activeInstructions,
      turns,
      agentTools,
      signal,
      (progress) => {
        if (progress.activeTool) {
          onPhase("pensando", `Preparando ${progress.activeTool}…`);
        } else if (progress.thinking) {
          onPhase("pensando", `Razonando… (${progress.chunks} fragmentos)`);
        } else {
          onPhase("pensando", `Generando respuesta… (${progress.chunks} fragmentos)`);
        }
      },
    );
    signal.throwIfAborted();

    if (step.text) finalText = step.text;
    turns.push({ role: "assistant", text: step.text, toolCalls: step.toolCalls });

    if (!step.toolCalls.length) {
      // Si el modelo ya consultó herramientas pero contestó solo teoría/análisis sin componer, le da 1 recordatorio concreto.
      if (usedAnyTool && !composed && !nudgedForCompose && stepIndex < maxAgentTurns - 2) {
        nudgedForCompose = true;
        turns.push({
          role: "user",
          text: `No analices el esquema ni describas el plan en texto. Ejecuta ahora qroma_medir y qroma_componer para aplicar el diseño real al lienzo según el encargo: "${prompt}"`,
        });
        continue;
      }
      break;
    }

    usedAnyTool = true;
    const results: AgentToolResult[] = [];
    for (const call of step.toolCalls) {
      signal.throwIfAborted();
      const info = phaseForTool(call.name);
      onPhase(info.phase, info.detail);
      const executed = await executeToolCall(call, source, signal);
      if (executed.composed) composed = executed.composed;
      results.push(executed.result);
    }
    turns.push({ role: "tool", results });
  }

  onPhase("listo", composed ? "Diseño listo" : "Respuesta lista");
  return {
    text: finalText || (composed ? "Listo, apliqué el diseño al lienzo." : "No se generó ningún cambio en el lienzo."),
    doc: composed?.doc ?? null,
    qroma: composed?.qroma ?? null,
    preview: composed?.preview ?? null,
  };
}

/** Ejecuta una llamada de herramienta solicitada por el modelo usando los módulos locales de Qroma. */
async function executeToolCall(
  call: AgentToolCall,
  currentDoc: TemplateDocument,
  signal: AbortSignal,
): Promise<{
  result: AgentToolResult;
  composed?: { doc: TemplateDocument; qroma: string; preview: string };
}> {
  if (call.parseError) {
    return {
      result: { callId: call.id, name: call.name, output: { error: call.parseError } },
    };
  }
  try {
    if (call.name === "qroma_catalogo") {
      const args = call.args;
      const includePreview = Boolean(args.vistaPrevia);
      const data = await agentCatalog({
        id: typeof args.id === "string" ? args.id : undefined,
        resource: typeof args.recurso === "string" ? args.recurso : undefined,
        resources: Array.isArray(args.recursos) ? args.recursos.filter((item): item is string => typeof item === "string") : undefined,
        part: typeof args.parte === "string" ? args.parte as CatalogPart : undefined,
        parts: Array.isArray(args.partes) ? args.partes.filter((item): item is CatalogPart => typeof item === "string") : undefined,
        // Pasa el valor crudo para que agentCatalog devuelva un error claro si el modelo envía una categoría inexistente.
        category: typeof args.categoria === "string" ? (args.categoria as PhotoCatalogCategory) : undefined,
        query: typeof args.buscar === "string" ? args.buscar : undefined,
        limit: typeof args.limite === "number" ? args.limite : undefined,
        operations: Array.isArray(args.operaciones) ? args.operaciones.filter((item): item is string => typeof item === "string") : undefined,
        compact: args.compacto === true,
        includePreview,
      });
      if ("preview" in data && typeof data.preview === "string") {
        const { preview, ...rest } = data;
        return { result: { callId: call.id, name: call.name, output: rest, previewBase64: preview } };
      }
      return { result: { callId: call.id, name: call.name, output: data } };
    }
    if (call.name === "qroma_frase") {
      const args = call.args;
      const measured = await measureTextPhrase({
        text: String(args.text ?? ""),
        font: String(args.font ?? "Inter Variable") as Parameters<typeof measureTextPhrase>[0]["font"],
        fontSize: Number(args.fontSize ?? 48),
        bold: Boolean(args.bold),
        italic: Boolean(args.italic),
        ...(typeof args.width === "number" ? { width: args.width } : {}),
      });
      return { result: { callId: call.id, name: call.name, output: measured } };
    }
    if (call.name === "qroma_medir") {
      // Compara estrictamente con true para que una cadena "false" enviada por un modelo no active la bandera.
      const report = await measureInBrowser(
        call.args.receta,
        currentDoc,
        call.args.vistaPrevia === true,
        call.args.compacto === true,
        call.args.soloAvisos === true,
        call.args.sinPaleta === true,
      );
      const { preview, ...metrics } = report;
      return {
        result: {
          callId: call.id,
          name: call.name,
          output: metrics,
          ...(preview ? { previewBase64: preview } : {}),
        },
      };
    }
    if (call.name === "qroma_componer") {
      const built = await composeInBrowser(call.args.receta, currentDoc);
      signal.throwIfAborted();
      const qroma = await encodeAiDesign(built.doc, signal);
      return {
        result: {
          callId: call.id,
          name: call.name,
          output: { ok: true, name: built.doc.name, width: built.doc.width, height: built.doc.height },
          previewBase64: built.preview,
        },
        composed: { doc: built.doc, qroma, preview: built.preview },
      };
    }
    return {
      result: { callId: call.id, name: call.name, output: { error: `Herramienta desconocida: ${call.name}` } },
    };
  } catch (error) {
    // Si la persona canceló la generación, propaga la cancelación para detener el bucle de inmediato.
    if (signal.aborted) throw error;
    // Devuelve el error estructurado al modelo para que corrija su receta en el siguiente turno.
    return {
      result: {
        callId: call.id,
        name: call.name,
        output: { error: error instanceof Error ? error.message : String(error) },
      },
    };
  }
}

/**
 * Solicita al proveedor BYOK una idea completa para rellenar el formulario de anuncio genérico.
 * Garantiza que los campos elegidos manualmente por la persona se conserven.
 */
export async function suggestLocalRevision(
  settings: AiSettings,
  photos: { id: string; label: string }[],
  choice: {
    tipo?: RevisionSuggestion["tipo"];
    diseno?: RevisionSuggestion["diseno"];
    formato?: RevisionSuggestion["formato"];
  },
  signal: AbortSignal,
): Promise<RevisionSuggestion> {
  const photoList = photos.slice(0, 40).map((item) => item.label).join(", ");
  const prompt = [
    "Propón una idea concreta y profesional en español para un anuncio promocional o informativo.",
    `Fotos disponibles en el catálogo (elige nombres descriptivos de esta lista): ${photoList}.`,
    `Preferencias fijadas por el usuario (respétalas si tienen valor): ${JSON.stringify(choice)}.`,
    "Devuelve un JSON con exactamente estas claves de texto (y zoom booleano):",
    'diseno ("revision"|"panel"|"franja"|"cartel"|"comparacion"), formato ("skyscraper"|"cabecera"|"medio"|"footer"), tipo ("servicio"|"producto"|"recomendación"|"tip"), categoria, titular, apoyo, impacto, frase, foto, zoom (boolean), etiqueta, decision, explicacion, destaque, boton, antesFoto, antesNombre, antesDetalle, ahoraNombre, ahoraDetalle, beneficio1, beneficio2, beneficio3.',
  ].join("\n\n");

  const parsed = await requestJsonCompletion(
    settings,
    "Eres un redactor publicitario en español (es-MX). Responde solo JSON válido con textos breves y claros.",
    prompt,
    signal,
  ) as Partial<RevisionSuggestion>;

  const validDisenos = new Set<RevisionSuggestion["diseno"]>(["revision", "panel", "franja", "cartel", "comparacion"]);
  const validFormatos = new Set<RevisionSuggestion["formato"]>(["skyscraper", "cabecera", "medio", "footer"]);
  const validTipos = new Set<RevisionSuggestion["tipo"]>(["servicio", "producto", "recomendación", "tip"]);

  const diseno = choice.diseno ?? (parsed.diseno && validDisenos.has(parsed.diseno) ? parsed.diseno : "revision");
  const formato = choice.formato ?? (parsed.formato && validFormatos.has(parsed.formato) ? parsed.formato : "skyscraper");
  const tipo = choice.tipo ?? (parsed.tipo && validTipos.has(parsed.tipo) ? parsed.tipo : "producto");
  const str = (value: unknown, fallback = "") => typeof value === "string" ? value.trim() : fallback;

  return {
    diseno,
    formato,
    tipo,
    categoria: str(parsed.categoria, "DESTACADO"),
    titular: str(parsed.titular, "Diseño que comunica"),
    apoyo: str(parsed.apoyo, "Solución práctica para"),
    impacto: str(parsed.impacto, "TU DÍA"),
    frase: str(parsed.frase, "Calidad y desempeño listos cuando los necesitas."),
    foto: str(parsed.foto, photos[0]?.label ?? "Laptop"),
    zoom: diseno === "cartel" || diseno === "comparacion" ? false : Boolean(parsed.zoom),
    etiqueta: str(parsed.etiqueta, "DETALLE CLAVE"),
    decision: str(parsed.decision, "¿Listo para dar el siguiente paso?"),
    explicacion: str(parsed.explicacion, "Compara opciones claras y elige la alternativa que mejor se adapta a tu proyecto."),
    destaque: str(parsed.destaque, ""),
    boton: str(parsed.boton, "Conocer más"),
    antesFoto: str(parsed.antesFoto, photos[1]?.label ?? photos[0]?.label ?? ""),
    antesNombre: str(parsed.antesNombre, "Antes"),
    antesDetalle: str(parsed.antesDetalle, "Proceso manual lento y sin orden."),
    ahoraNombre: str(parsed.ahoraNombre, "Ahora"),
    ahoraDetalle: str(parsed.ahoraDetalle, "Flujo ágil con resultados consistentes."),
    beneficio1: str(parsed.beneficio1, "Ahorra tiempo desde el primer día"),
    beneficio2: str(parsed.beneficio2, "Resultados profesionales y editables"),
    beneficio3: str(parsed.beneficio3, "Listo para publicar en cualquier formato"),
  };
}
