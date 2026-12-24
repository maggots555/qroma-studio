import { editorialPatterns } from "./editorialPatterns";
import type { LayerData } from "./model";

// Propiedades ofrece estos diseños por tipo de capa. Las claves viajan con el documento v1 y Zod las valida.
export const backgroundDesigns = [
  { id: "plain", label: "Color sólido" },
  { id: "spectrum", label: "Espectro" },
  { id: "gradientLinear", label: "Degradado lineal" },
  { id: "gradientRadial", label: "Degradado radial" },
  { id: "gradientTrio", label: "Degradado de tres colores" },
  { id: "backgroundSplit", label: "Corte bicolor" },
  { id: "backgroundHalo", label: "Halo lateral" },
  { id: "backgroundAurora", label: "Aurora multicolor" },
] as const;

// Cada paleta trae el color inicial, el intermedio y el final que puede usar un fondo.
export const backgroundPalettes = [
  { id: "electric", label: "Azul eléctrico", colors: ["#163eb7", "#5878f2", "#101c42"] },
  { id: "graphite", label: "Grafito", colors: ["#384952", "#263641", "#0d161e"] },
  { id: "mint", label: "Menta fría", colors: ["#d9f2e5", "#7ec9af", "#245c62"] },
  { id: "copper", label: "Cobre", colors: ["#ffe7cd", "#d28356", "#622f38"] },
  { id: "berry", label: "Ciruela", colors: ["#ebd9fc", "#a779c9", "#483266"] },
  { id: "sand", label: "Arena y tinta", colors: ["#f7eed8", "#baac8d", "#253943"] },
  { id: "warmPaper", label: "Papel cálido", colors: ["#f6f1e7", "#eadbc8", "#c45c26"] },
  { id: "terracotta", label: "Terracota", colors: ["#c45c26", "#9a3412", "#271713"] },
  { id: "forestNight", label: "Bosque nocturno", colors: ["#14332a", "#1f4f42", "#091713"] },
  { id: "concertNight", label: "Noche de concierto", colors: ["#1e1b4b", "#7c3aed", "#0f172a"] },
] as const;

export const brandDesigns = [
  { id: "plain", label: "Imagen propia" },
  { id: "wordmark", label: "Trazo de señal" },
  { id: "brandChip", label: "Microchip y texto" },
  { id: "brandScreen", label: "Pantalla y texto" },
  { id: "brandLaptop", label: "Laptop y texto" },
  { id: "brandShield", label: "Escudo y texto" },
  { id: "brandLink", label: "Enlace y texto" },
  { id: "brandHex", label: "Hexágono y texto" },
  { id: "brandSpark", label: "Destello y texto" },
  { id: "brandWrench", label: "Llave y texto" },
  { id: "brandPackage", label: "Paquete y texto" },
  { id: "brandBolt", label: "Rayo y texto" },
  { id: "brandType", label: "Solo texto" },
] as const;

export const badgeDesigns = [
  { id: "plain", label: "Cápsula" },
  { id: "badgeSquare", label: "Placa rectangular" },
  { id: "badgeOutline", label: "Marco sin relleno" },
  { id: "badgeCut", label: "Esquinas recortadas" },
  { id: "badgeTag", label: "Etiqueta con perforación" },
  { id: "badgeTicket", label: "Cupón troquelado" },
  { id: "badgeTab", label: "Pestaña" },
  { id: "badgeDouble", label: "Borde doble" },
  { id: "badgePennant", label: "Banderín" },
  { id: "badgeStamp", label: "Sello dentado" },
  { id: "badgeFold", label: "Esquina doblada" },
] as const;

// Los estilos de texto libre permiten elegir bloque recto/en arco, sello circular cerrado de 360° o banda repetida.
export const textDesigns = [
  { id: "plain", label: "Recto o en arco" },
  { id: "textRing", label: "Sello circular 360°" },
  { id: "textMarquee", label: "Banda repetida" },
] as const;

// Los marcos recortan la presentación. La foto original y su máscara de retoque se conservan.
export const photoFrames = [
  { id: "plain", label: "Rectangular" },
  { id: "photoRound", label: "Circular" },
  { id: "photoOval", label: "Ovalado" },
  { id: "photoRounded", label: "Esquinas redondeadas" },
  { id: "photoChamfer", label: "Esquinas biseladas" },
  { id: "photoArch", label: "Arco superior" },
  { id: "photoStamp", label: "Estampilla postal" },
  { id: "photoTorn", label: "Papel rasgado" },
  { id: "photoBlob", label: "Mancha orgánica" },
  { id: "photoPolaroid", label: "Polaroid instantánea" },
  { id: "photoFilm", label: "Película 35 mm" },
] as const;

// La galería y Propiedades comparten los patrones tecnológicos y las tramas editoriales.
export const techDesigns = [
  { id: "rings", label: "Órbitas", ratio: 1.25, ink: "#8780e9", group: "Tecnología" as const },
  { id: "wave", label: "Onda de señal", ratio: 4, ink: "#568aed", group: "Tecnología" as const },
  { id: "techPulse", label: "Pulso digital", ratio: 3.2, ink: "#378b9a", group: "Tecnología" as const },
  { id: "techGrid", label: "Retícula", ratio: 1.5, ink: "#618ba2", group: "Tecnología" as const },
  { id: "techCircuit", label: "Circuito impreso", ratio: 1.5, ink: "#2b9391", group: "Tecnología" as const },
  { id: "techDots", label: "Matriz de puntos", ratio: 1.5, ink: "#7775c9", group: "Tecnología" as const },
  { id: "techHex", label: "Panal hexagonal", ratio: 1.6, ink: "#409ca6", group: "Tecnología" as const },
  { id: "techScan", label: "Líneas de escaneo", ratio: 1.6, ink: "#688ac0", group: "Tecnología" as const },
  { id: "techBars", label: "Barras de datos", ratio: 2.3, ink: "#4d9ba3", group: "Tecnología" as const },
  { id: "techScope", label: "Ondas de osciloscopio", ratio: 2.2, ink: "#8f81de", group: "Tecnología" as const },
  ...editorialPatterns,
] as const;

export type TechStyle = (typeof techDesigns)[number]["id"];

// Los controles guardan solo los ajustes elegidos. Su ausencia conserva los dibujos de plantillas anteriores.
export const designLimits = {
  density: { min: 3, max: 60 },
  stroke: { min: 1, max: 300 },
  angle: { min: 0, max: 360 },
  balance: { min: 10, max: 90 },
  tracking: { min: 0, max: 30 },
  leading: { min: 0.8, max: 2.5 },
  // 64 px alcanza para un título grande. El valor sigue siendo píxeles del anuncio, no un porcentaje.
  textOutlineWidth: { min: 0, max: 64 },
  textShadowOpacity: { min: 0, max: 1 },
  frameCut: { min: 1, max: 50 },
} as const;

export const defaultLineHeight = 1.04;

// Se aplican al texto existente. La proporción de letra toma como referencia el alto de su caja.
export const textPresets = [
  { id: "heading", label: "Título de producto", font: "Inter Variable", bold: true, ratio: 0.73, tracking: 0, leading: defaultLineHeight },
  { id: "model", label: "Modelo o SKU", font: "Courier New", bold: true, ratio: 0.54, tracking: 10, leading: 1.15 },
  { id: "specs", label: "Ficha técnica", font: "Arial", bold: false, ratio: 0.29, tracking: 1, leading: 1.38 },
  { id: "editorial", label: "Texto editorial", font: "Georgia", bold: false, ratio: 0.52, tracking: 0, leading: 1.22 },
  { id: "cta", label: "Llamado a la acción", font: "Inter Variable", bold: true, ratio: 0.58, tracking: 4, leading: 1.12 },
  { id: "price", label: "Precio destacado", font: "Inter Variable", bold: true, ratio: 0.82, tracking: 0, leading: 0.96 },
  { id: "warranty", label: "Línea de garantía", font: "Arial", bold: true, ratio: 0.48, tracking: 2, leading: 1.15 },
  { id: "finePrint", label: "Nota al pie", font: "Arial", bold: false, ratio: 0.34, tracking: 0, leading: 1.32 },
  { id: "posterTitle", label: "Titular de cartel", font: "Bricolage Grotesque", bold: true, ratio: 0.78, tracking: 0, leading: 0.98 },
  { id: "quoteBody", label: "Cita destacada", font: "Fraunces", bold: false, ratio: 0.56, tracking: 0, leading: 1.18 },
  { id: "quoteAuthor", label: "Autor o firma", font: "Bricolage Grotesque", bold: true, ratio: 0.46, tracking: 3, leading: 1.15 },
  { id: "eventDate", label: "Fecha y lugar", font: "Montserrat", bold: true, ratio: 0.5, tracking: 6, leading: 1.2 },
  { id: "memeCaption", label: "Pie de meme", font: "Barlow Condensed", bold: true, ratio: 0.84, tracking: 1, leading: 0.96 },
  { id: "editorialBody", label: "Párrafo editorial", font: "Atkinson Hyperlegible Next", bold: false, ratio: 0.32, tracking: 0, leading: 1.42 },
] as const;

export const defaultGradientEnd = "#152747";
export const defaultGradientMiddle = "#42ada9";
export const spectrumGradientEnd = "#cec6ff";

/** Identifica los diseños de logo que dibujan texto y pueden funcionar sin una imagen. */
export function isBrandStyle(style: LayerData["style"]) {
  return style !== "plain" && brandDesigns.some(({ id }) => id === style);
}

/** Indica qué logos combinan un símbolo personalizable con texto. */
export function hasBrandSymbol(style: LayerData["style"]) {
  return isBrandStyle(style) && style !== "brandType" && style !== "wordmark";
}

/** Identifica el logo de texto efectivo. Una imagen guardada sigue teniendo prioridad en documentos anteriores. */
export function hasBrandArtwork(item: LayerData) {
  return item.kind === "logo" && !item.assetId && isBrandStyle(item.style);
}

/** Devuelve los datos del patrón tecnológico para el dibujo y sus controles. */
export function techDesignOf(style: string) {
  return techDesigns.find(({ id }) => id === style);
}

/**
 * Indica qué propiedad de color pinta una forma, ícono, diagonal o trama de capa `graphic`.
 * Las tramas y patrones tecnológicos (`techDesigns`) usan `ink`; el resto usa `color`.
 */
export function graphicStylePaint(style: string): "color" | "ink" {
  return techDesignOf(style) ? "ink" : "color";
}

/** Indica si el fondo elegido mezcla colores y necesita controles de degradado. */
export function isGradientStyle(style: LayerData["style"]) {
  return style !== "plain" && backgroundDesigns.some(({ id }) => id === style);
}

/** Indica si el fondo nace de un punto de luz y no tiene un ángulo de recorrido. */
export function isRadialStyle(style: LayerData["style"]) {
  return style === "gradientRadial" || style === "backgroundHalo";
}

/** Devuelve la dirección del degradado en grados. Espectro parte de la diagonal de su caja y Aurora de 45°. */
export function gradientAngleOf(item: LayerData) {
  if (item.design?.angle !== undefined) return item.design.angle;
  if (item.style === "backgroundAurora") return 45;
  return item.style === "spectrum" ? 360 - Math.atan2(item.height, item.width) * 180 / Math.PI : 315;
}

/** Devuelve la cantidad de elementos que usa un patrón si la persona deja su densidad inicial. */
export function patternDensity(style: TechStyle) {
  if (style === "wave") return 46;
  if (style === "patGrain") return 24;
  if (style === "patPaperFiber") return 20;
  if (style === "rings") return 16;
  return 12;
}

/** Prepara un patrón nuevo en el centro del anuncio, con medidas en píxeles y su color inicial. */
export function techPlacement(design: (typeof techDesigns)[number], width: number, height: number): Partial<LayerData> {
  // Limitamos ambos ejes para que el patrón también quepa en banners angostos.
  const boxHeight = Math.max(1, Math.round(Math.min(height * 0.55, width * 0.6 / design.ratio)));
  const boxWidth = Math.max(1, Math.round(Math.min(width, boxHeight * design.ratio)));
  return {
    name: design.label, style: design.id, ink: design.ink, width: boxWidth, height: boxHeight,
    x: Math.round((width - boxWidth) / 2), y: Math.round((height - boxHeight) / 2),
  };
}
