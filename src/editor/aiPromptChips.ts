import { canvasFormats } from "./canvasFormats";
import { equipmentSale } from "./equipmentSale";

/**
 * Encargos listos para el chat de IA.
 *
 * Cada opción abre el tamaño del anuncio y deja en el cuadro el mismo tipo de pedido
 * que ya produjo una plantilla completa. El texto es lo que recibe Gemini.
 */

export type AiPromptChip = {
  id: "anuncio";
  label: string;
  description: string;
  width: number;
  height: number;
  prompt: string;
};

export const revisionTipos = ["servicio", "producto", "recomendación", "tip"] as const;

export type RevisionTipo = (typeof revisionTipos)[number];

/** Diseños del formulario. family nombra la composición que usa el encargo de Gemini. */
export const revisionDisenos = [
  { id: "revision", label: "Revisión", family: "Ficha de revisión", preview: "designs/revision.webp" },
  { id: "panel", label: "Panel de producto", family: "Panel inclinado", preview: "designs/panel.webp" },
  { id: "franja", label: "Franja", family: "Banner con corte diagonal", preview: "designs/franja.webp" },
  { id: "cartel", label: "Cartel", family: "Cartel gráfico", preview: "designs/cartel.webp" },
  { id: "comparacion", label: "Comparación", family: "Comparación", preview: "designs/comparacion.webp" },
  { id: equipmentSale.id, label: equipmentSale.label, family: equipmentSale.label, preview: "designs/venta-equipos.webp" },
] as const;

export type RevisionDiseno = (typeof revisionDisenos)[number]["id"];

export type RevisionFormato = (typeof canvasFormats)[number]["id"];

/** Para sugerencias, la IA solo elige diseños que no requieren datos de venta reales. */
export type RevisionChoice = {
  tipo: RevisionTipo | "";
  diseno: Exclude<RevisionDiseno, typeof equipmentSale.id> | "";
  formato: RevisionFormato | "";
};

/** Datos que la persona llena en el formulario. El encargo se arma con estos campos. */
export type RevisionTheme = {
  diseno: RevisionDiseno | "";
  formato: RevisionFormato | "";
  tipo: RevisionTipo | "";
  categoria: string;
  titular: string;
  apoyo: string;
  impacto: string;
  frase: string;
  foto: string;
  zoom: boolean;
  etiqueta: string;
  decision: string;
  explicacion: string;
  destaque: string;
  boton: string;
  antesFoto: string;
  antesNombre: string;
  antesDetalle: string;
  ahoraNombre: string;
  ahoraDetalle: string;
  beneficio1: string;
  beneficio2: string;
  beneficio3: string;
};

// Ejemplo neutro de punto de partida que la persona puede editar o sustituir con «Sugerencias».
export const revisionExample: RevisionTheme = {
  diseno: "revision",
  formato: "skyscraper",
  tipo: "producto",
  categoria: "NUEVA COLECCIÓN",
  titular: "Sonido de estudio",
  apoyo: "Precisión en cada",
  impacto: "DETALLE",
  frase: "Comodidad ligera y audio nítido para jornadas largas de trabajo o creación.",
  foto: "Audífonos",
  zoom: true,
  etiqueta: "ACABADO METÁLICO",
  decision: "¿Listo para mejorar tu espacio?",
  explicacion: "Materiales durables y batería para todo el día con un diseño sobrio que combina con tu equipo.",
  destaque: "todo el día",
  boton: "Conocer más",
  antesFoto: "",
  antesNombre: "",
  antesDetalle: "",
  ahoraNombre: "",
  ahoraDetalle: "",
  beneficio1: "",
  beneficio2: "",
  beneficio3: "",
};

/**
 * Arma el encargo con el diseño y el tamaño elegidos.
 * El bloque Tema sale de los campos. La familia indica la composición y el tamaño manda el lienzo.
 * Si el tamaño no es el de la muestra de esa familia, Gemini recalcula la posición.
 */
function revisionBrief(theme: string, family: string, width: number, height: number) {
  return [
    `Haz una plantilla nueva, en blanco, de ${width}×${height} píxeles. No uses el lienzo abierto ni una plantilla del catálogo.`,
    theme,
    `Usa como base la familia ${family} y cámbiala con este tema: otras frases, la foto que nombra el tema y la posición que haga falta para que el texto quepa. Si este tamaño no es el de la muestra, recalcula x, y, width y height. Conserva la relación de las capas de esa familia.`,
    "Si el tema dice Zoom: sí y el diseño no es Comparación, señala el detalle con un recorte circular y usa el encuadre de la ficha. Si el fondo ya es transparent o dark, no uses clear-light. Si dice Zoom: no, deja la foto completa y no agregues guía, punto, aumento, anillo ni etiqueta.",
    "Si el tema trae Comparación, arma las dos tarjetas con la foto de antes y la foto de ahora, sus nombres, sus detalles y los tres beneficios. La flecha entre las tarjetas apunta hacia abajo. No uses la lupa ni el teléfono.",
    "No agregues precio, teléfono, iconos de más ni un segundo botón. El titular, la línea de apoyo, la palabra de impacto, la frase, la explicación, la etiqueta y el botón quedan editables en el texto. La foto queda editable en imagen y encuadre.",
    "Mide antes de dibujar. Corrige el contraste, el texto encogido o recortado, lo que tape una palabra y lo que se salga del margen. El símbolo del logo tiene que verse completo.",
  ].join("\n\n");
}

/**
 * Convierte el formulario en el texto que se envía a Gemini.
 * Recorta cada campo. Si no hay zoom, no manda etiqueta. Cartel y comparación nunca piden lupa.
 * Si el diseño es comparación, agrega la foto de antes, los nombres, los detalles y los tres beneficios.
 */
export function revisionPrompt(theme: RevisionTheme) {
  const diseno = revisionDisenos.find((item) => item.id === theme.diseno);
  const formato = canvasFormats.find((item) => item.id === theme.formato);
  // La ficha de venta tiene su propia receta, sin los campos de revisión.
  if (!diseno || diseno.id === equipmentSale.id || !formato || !theme.tipo) return "";
  const line = (label: string, value: string) => `${label}: ${value.trim()}`;
  // Esos dos diseños no usan lupa. Aunque el formulario la hubiera dejado encendida, el encargo la apaga.
  const zoom = theme.zoom && diseno.id !== "comparacion" && diseno.id !== "cartel";
  return revisionBrief([
    "Tema. Usa estos datos y no mezcles frases de otro ejemplo.",
    line("Tipo", theme.tipo),
    line("Categoría", theme.categoria),
    line("Titular", theme.titular),
    line("Línea de apoyo", theme.apoyo),
    line("Palabra de impacto", theme.impacto),
    line("Frase", theme.frase),
    line("Foto", theme.foto),
    line("Zoom", zoom ? "sí" : "no"),
    line("Etiqueta del zoom", zoom ? theme.etiqueta : "ninguna"),
    line("Decisión o beneficio", theme.decision),
    line("Explicación", theme.explicacion),
    line("Palabras destacadas", theme.destaque.trim() ? theme.destaque : "ninguna"),
    line("Botón", theme.boton),
    ...(diseno.id === "comparacion" ? [
      "Comparación. Estas dos fotos son distintas y las dos están en el catálogo.",
      line("Foto de antes", theme.antesFoto),
      line("Nombre de antes", theme.antesNombre),
      line("Detalle de antes", theme.antesDetalle),
      line("Foto de ahora", theme.foto),
      line("Nombre de ahora", theme.ahoraNombre),
      line("Detalle de ahora", theme.ahoraDetalle),
      line("Beneficio 1", theme.beneficio1),
      line("Beneficio 2", theme.beneficio2),
      line("Beneficio 3", theme.beneficio3),
    ] : []),
  ].join("\n"), diseno.family, formato.width, formato.height);
}

// La tarjeta abre el formulario. El encargo se arma al enviar, con el diseño y el tamaño elegidos.
export const aiPromptChips: readonly AiPromptChip[] = [
  {
    id: "anuncio",
    label: "Anuncio",
    description: "Diseño, medida y tipo",
    width: 480,
    height: 1200,
    prompt: revisionPrompt(revisionExample),
  },
];
