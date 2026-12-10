import { z } from "zod";
import { arcArrowheads, arcLimits } from "./arcGeometry";
import { badgeBorderLimits } from "./badgeBorder";
import { designLimits } from "./designs";
import { photoFilters, photoOverlayLimits } from "./photoStyle";
import { reflectionHeightLimits, reflectionOpacityLimits } from "./photoReflection";
import { textVerticalAligns } from "./textVerticalAlign";

const number = z.number();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

/**
 * Esquema estricto de ajustes opcionales `layer.design` del documento v1.
 * Todos los campos son opcionales para mantener 100 % compatibilidad con archivos guardados previamente.
 */
export const layerDesignSchema = z.strictObject({
  endColor: hex.optional(),
  gradientFill: z.boolean().optional().describe("Activa el degradado lineal de dos colores en una cápsula o placa rectangular."),
  badgeBorderWidth: number.min(badgeBorderLimits.min).max(badgeBorderLimits.max)
    .describe("Grosor del borde exterior en píxeles del anuncio para un distintivo relleno o un rectángulo gráfico. 0 lo apaga.").optional(),
  badgeBorderColor: hex.describe("Color hexadecimal del borde exterior de un distintivo relleno o rectángulo gráfico.").optional(),
  middleColor: hex.optional(),
  symbolColor: hex.optional(),
  textOutlineColor: hex.optional(),
  angle: number.min(designLimits.angle.min).max(designLimits.angle.max).optional(),
  density: number.int().min(designLimits.density.min).max(designLimits.density.max).optional(),
  stroke: number.min(designLimits.stroke.min).max(designLimits.stroke.max).optional(),
  balance: number.min(designLimits.balance.min).max(designLimits.balance.max).optional(),
  tracking: number.min(designLimits.tracking.min).max(designLimits.tracking.max).optional(),
  leading: number.min(designLimits.leading.min).max(designLimits.leading.max).optional(),
  verticalAlign: z.enum(textVerticalAligns)
    .describe("Alineación vertical dentro de la caja de texto: top, middle o bottom.").optional(),
  // El contorno se guarda en píxeles del anuncio (0 a 64) y la opacidad de sombra como proporción entre 0 y 1.
  textOutlineWidth: number.min(designLimits.textOutlineWidth.min).max(designLimits.textOutlineWidth.max).optional(),
  textShadowOpacity: number.min(designLimits.textShadowOpacity.min).max(designLimits.textShadowOpacity.max).optional(),
  textShadowColor: hex.describe("Color hexadecimal de la sombra del texto. Si se omite, la sombra queda negra.").optional(),
  shapeShadowColor: hex.describe("Color hexadecimal de la sombra corta de un distintivo o una forma. Si se omite, la sombra queda negra.").optional(),
  frameCut: number.min(designLimits.frameCut.min).max(designLimits.frameCut.max).optional(),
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
    .describe("Acabado de color en una foto: none, bw, warm, cool o contrast.").optional(),
  // El arco se guarda en grados horarios desde arriba y el grosor como porcentaje del radio.
  arcStart: number.min(arcLimits.arcStart.min).max(arcLimits.arcStart.max).describe("Inicio en grados. 0 apunta hacia arriba.").optional(),
  arcSweep: number.min(arcLimits.arcSweep.min).max(arcLimits.arcSweep.max).describe("Apertura en grados en sentido horario. 360 cierra el arco.").optional(),
  arcThickness: number.min(arcLimits.arcThickness.min).max(arcLimits.arcThickness.max).describe("Grosor del arco o anillo como porcentaje del radio.").optional(),
  arcArrowheads: z.enum(arcArrowheads).describe("Puntas al inicio, al final o en ambos extremos de un arco abierto.").optional(),
  flip: z.boolean().optional(),
});
