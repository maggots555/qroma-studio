import { aliasKey, asRecord } from "./recipeValues";
import type { LayerData } from "./model";

// El segundo color no vive en la capa. El documento lo guarda dentro de design.
const designKeys = new Set([
  "endColor", "gradientFill", "badgeBorderWidth", "badgeBorderColor", "middleColor", "symbolColor", "textOutlineColor",
  "angle", "density", "stroke", "balance", "tracking", "leading",
  "textOutlineWidth", "textShadowOpacity", "textShadowColor", "shapeShadowColor", "frameCut", "reflectionOpacity", "reflectionHeight",
  "arcStart", "arcSweep", "arcThickness", "arcArrowheads", "flip",
]);
const endColorAliases = new Set([
  "colorb", "color2", "secondarycolor", "secondary", "endcolor", "gradientend", "colorend", "tocolor", "stop2",
]);
const middleColorAliases = new Set(["colorc", "color3", "tertiarycolor", "middlecolor"]);
// El relleno sólido y el primer color de un degradado se guardan en el color principal de la capa.
const startColorAliases = new Set(["colora", "color1", "primarycolor", "startcolor", "fill"]);

/**
 * Acomoda los colores de la receta. fill y el color inicial van en set.color,
 * mientras que colorB y los otros nombres del color final van en design.endColor.
 * Un campo que no es un color, como sombra, se deja para que la validación lo nombre.
 */
export function foldDesignFields(set: Record<string, unknown>) {
  const originalDesign = asRecord(set.design);
  const design = { ...originalDesign };
  let askedForGradient = false;
  for (const key of designKeys) {
    if (set[key] !== undefined && design[key] === undefined) design[key] = set[key];
    delete set[key];
  }
  for (const source of [set, design]) {
    for (const key of Object.keys(source)) {
      if (designKeys.has(key) || key === "color") continue;
      const folded = aliasKey(key);
      if (endColorAliases.has(folded)) {
        if (design.endColor === undefined) design.endColor = source[key];
        askedForGradient = true;
        delete source[key];
      } else if (middleColorAliases.has(folded)) {
        if (design.middleColor === undefined) design.middleColor = source[key];
        delete source[key];
      } else if (startColorAliases.has(folded)) {
        if (set.color === undefined) set.color = source[key];
        delete source[key];
      }
    }
  }
  const colors = Array.isArray(set.colors) ? set.colors : null;
  if (colors) {
    const [start, second, third] = colors;
    if (set.color === undefined && typeof start === "string") set.color = start;
    if (design.endColor === undefined && typeof second === "string") {
      design.endColor = second;
      askedForGradient = true;
    }
    if (design.middleColor === undefined && typeof third === "string") design.middleColor = third;
    delete set.colors;
  }
  const gradient = asRecord(set.gradient);
  if (gradient) {
    const start = gradient.from ?? gradient.start ?? gradient.color;
    const end = gradient.to ?? gradient.end ?? gradient.colorB;
    if (set.color === undefined && typeof start === "string") set.color = start;
    if (design.endColor === undefined && typeof end === "string") {
      design.endColor = end;
      askedForGradient = true;
    }
    delete set.gradient;
  }
  if (askedForGradient && design.gradientFill === undefined) {
    // La placa tiene un estilo propio. Para plain o un estilo omitido, el dibujante decide con la capa a la vista.
    if (set.style === "badgeSquare") design.gradientFill = true;
    else if (set.style === undefined || set.style === "plain") set.style = "gradientLinear";
  }
  // La sombra corta vive en la capa, como la de la foto. Si llegó dentro de design, se sube antes de validar.
  if (design.shapeShadow !== undefined && set.shapeShadow === undefined) set.shapeShadow = design.shapeShadow;
  delete design.shapeShadow;
  // Reemplaza el objeto original aunque quede vacío después de mover su único color a la capa.
  if (originalDesign || Object.keys(design).length) set.design = design;
}

/** Aplica al relleno del distintivo el degradado que pidió una receta a través del estilo lineal. */
export function resolveRecipeGradient(
  target: Pick<LayerData, "kind" | "style">,
  set: Partial<LayerData>,
): Partial<LayerData> {
  if (target.kind !== "badge" || set.style !== "gradientLinear") return set;
  // Las recetas anteriores podían guardar gradientLinear en un distintivo que el lienzo dibujaba como cápsula.
  const style = target.style === "gradientLinear" ? "plain" : target.style;
  return { ...set, style, design: { ...set.design, gradientFill: set.design?.gradientFill ?? true } };
}
