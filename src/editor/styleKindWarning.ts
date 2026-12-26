import {
  backgroundDesigns, badgeDesigns, brandDesigns, photoFrames, techDesigns, textDesigns,
} from "./designs";
import { diagonalBandStyles } from "./diagonals";
import { graphicStyles } from "./graphics";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Aviso accionable cuando una capa usa un `style` que no pertenece a su `kind`
 * (por ejemplo `style: "brandShield"` en un `graphic`, o `style: "photoPolaroid"` en un `badge`).
 * Evita que el motor dibuje silenciosamente un rectángulo sólido de respaldo sin explicar el motivo.
 */
export type UnknownStyleWarning = {
  layer: string;
  index: number;
  code: "UNKNOWN_STYLE";
  /** Tipo de capa declarado en el documento (`graphic`, `logo`, `badge`, etc.). */
  kind: LayerData["kind"];
  /** Estilo que no existe dentro de la familia de `kind`. */
  style: string;
  /** Tipo correcto cuando el mismo estilo sí existe en otra familia del catálogo. */
  expectedKind?: LayerData["kind"];
  /** Instrucción directa en español para corregir la capa o la receta. */
  hint: string;
};

// Catálogo oficial de estilos válidos por tipo de capa, derivado de las mismas fuentes del editor y el lienzo.
const validStylesByKind: Record<LayerData["kind"], ReadonlySet<string>> = {
  background: new Set(backgroundDesigns.map(({ id }) => id)),
  photo: new Set(photoFrames.map(({ id }) => id)),
  text: new Set(textDesigns.map(({ id }) => id)),
  badge: new Set(badgeDesigns.map(({ id }) => id)),
  logo: new Set(brandDesigns.map(({ id }) => id)),
  graphic: new Set([
    ...graphicStyles,
    ...diagonalBandStyles,
    ...techDesigns.map(({ id }) => id),
  ]),
};

// Orden estable para sugerir el tipo correcto cuando un estilo fue colocado en la familia equivocada.
const kindSearchOrder: readonly LayerData["kind"][] = [
  "logo",
  "graphic",
  "badge",
  "photo",
  "text",
  "background",
];

/**
 * Busca en qué tipo de capa del catálogo vive un `style` que no coincide con `currentKind`.
 * Omite estilos compartidos como `"plain"`, porque siempre son válidos dentro de su propia familia.
 */
function findExpectedKind(style: string, currentKind: LayerData["kind"]): LayerData["kind"] | undefined {
  for (const candidate of kindSearchOrder) {
    if (candidate === currentKind) continue;
    if (validStylesByKind[candidate].has(style)) return candidate;
  }
  return undefined;
}

/**
 * Audita las capas visibles de un documento y emite avisos accionables `UNKNOWN_STYLE`
 * para cualquier `style` que no pertenezca a la familia de su `kind`.
 *
 * Las capas `photo` o `logo` con `assetId` se omiten cuando solo usan imagen incrustada,
 * salvo que hayan pedido explícitamente un marco/estilo ajeno a su familia.
 */
export function unknownStyleWarnings(doc: Pick<TemplateDocument, "layers">): UnknownStyleWarning[] {
  const warnings: UnknownStyleWarning[] = [];
  doc.layers.forEach((item, index) => {
    // Una capa oculta o completamente transparente no engaña visualmente en el lienzo.
    if (!item.visible || item.opacity === 0) return;
    const allowed = validStylesByKind[item.kind];
    if (allowed.has(item.style)) return;

    const expectedKind = findExpectedKind(item.style, item.kind);
    const hint = expectedKind
      ? `El estilo «${item.style}» pertenece a kind: "${expectedKind}", no a kind: "${item.kind}". Cambia kind a "${expectedKind}" o usa un estilo válido de "${item.kind}".`
      : `El estilo «${item.style}» no existe en kind: "${item.kind}". Revisa qroma_catalogo (parte: "formas") para elegir un estilo válido.`;

    warnings.push({
      layer: item.name,
      index,
      code: "UNKNOWN_STYLE",
      kind: item.kind,
      style: item.style,
      ...(expectedKind && { expectedKind }),
      hint,
    });
  });
  return warnings;
}
