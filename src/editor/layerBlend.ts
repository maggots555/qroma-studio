/**
 * Modos de mezcla que una capa puede guardar.
 * Si el campo no está, la capa pinta encima de lo anterior, como hasta ahora.
 * Los nombres son los del lienzo: la receta, el inspector y Konva usan el mismo texto.
 */
export const blendModes = ["multiply", "screen", "overlay"] as const;

/** Modo guardado en el documento. Vacío significa pintura normal. */
export type BlendMode = (typeof blendModes)[number];

/** Nombre visible de cada modo. El valor guardado sigue siendo el del lienzo. */
export const blendModeLabels: Record<BlendMode, string> = {
  multiply: "Multiplicar",
  screen: "Trama",
  overlay: "Superponer",
};

/**
 * Indica si la capa puede mezclarse con lo que ya está dibujado debajo.
 * El fondo no tiene nada debajo: Multiplicar contra el lienzo vacío abre un hueco en el PNG.
 */
export function acceptsLayerBlend(item: { kind: string }) {
  return item.kind !== "background";
}

/**
 * Prepara la mezcla que Konva aplica al grupo de la capa.
 * Sin modo no cambia el dibujo. Con modo, aplana la capa y combina ese resultado una sola vez,
 * para que el texto, la placa y la sombra se mezclen juntos y no cada trazo por separado.
 */
export function layerBlendProps(blend: BlendMode | undefined) {
  if (!blend) return {};
  return { globalCompositeOperation: blend, isolated: true as const };
}
