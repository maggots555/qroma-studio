import {
  findContainerChildren,
  fitContainerPatch,
  isContainerRotated,
  isFittableContainer,
  resolveFitContainerChange,
  type FitContainerAxis,
} from "./containerFit";
import { layerBounds, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Motor puro para ajustar e igualar un conjunto de contenedores gemelos (tarjetas `plain` o globos)
 * a su contenido interior real, conservando una altura (y/o ancho) común entre todos.
 *
 * Comparte la misma lógica entre `SelectionCardFit` (Inspector), recetas JSON, MCP y chat BYOK.
 */

export const fitContainerMatches = ["height", "width", "both"] as const;
export type FitContainerMatch = (typeof fitContainerMatches)[number];

export const fitContainerAligns = ["top", "center", "bottom"] as const;
export type FitContainerAlign = (typeof fitContainerAligns)[number];

/** Opciones para ajustar e igualar 2 o más contenedores alrededor de su contenido interior. */
export type FitContainerGroupOptions = {
  /** Margen interior deseado en píxeles (0 a 400). Si se omite, cada tarjeta respeta `design.padding` o su margen superior. */
  padding?: number;
  /** Eje de ajuste individual previo a la igualación (`"height"` por defecto o `"both"`). */
  axis?: FitContainerAxis;
  /** Qué dimensión igualar entre los contenedores (`"height"` por defecto, `"width"` o `"both"`). */
  match?: FitContainerMatch;
  /** Alineación vertical del contenido dentro de la altura común (`"top"` por defecto, `"center"` o `"bottom"`). */
  align?: FitContainerAlign;
  /** Función opcional para medir la caja visual real de cada capa hija (renglones de texto u `opaqueBounds`). */
  measureChild?: (layer: LayerData) => Bounds | null;
};

/** Resultado de un ajuste grupal listo para aplicar en un solo paso atómico del historial o receta. */
export type ContainerGroupPatch = {
  id: string;
  patch: { x?: number; y: number; width?: number; height: number };
};

/** Plan de estado para el control «Igualar alto al contenido» en `SelectionLayout` (probado en `planes.test.ts`). */
export type GroupCardFitPlan = {
  visible: boolean;
  disabled: boolean;
  reason?: string;
  targets: LayerData[];
};

/** Redondea una coordenada en píxeles a dos decimales para parches deterministas. */
function roundPx(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Calcula los parches `{ id, patch }` para ajustar cada contenedor de `containers` a su contenido interior
 * y luego igualar sus dimensiones (`height`, `width` o `both`) al mayor valor necesario entre todos.
 *
 * - Con `align: "top"` (defecto): las tarjetas más bajas crecen hacia abajo conservando su borde superior.
 * - Con `align: "center"`: reparte la diferencia mitad arriba y mitad abajo.
 * - Con `align: "bottom"`: crece hacia arriba conservando el borde inferior.
 */
export function fitContainerGroupPatches(
  containers: readonly LayerData[],
  layers: readonly LayerData[],
  options: FitContainerGroupOptions = {},
): ContainerGroupPatch[] {
  if (containers.length < 2) {
    throw Error("Elige al menos dos contenedores distintos para igualarlos.");
  }
  const uniqueIds = new Set(containers.map((entry) => entry.id));
  if (uniqueIds.size !== containers.length) {
    throw Error("Selecciona contenedores distintos para igualarlos.");
  }
  if (containers.some((entry) => entry.locked)) {
    throw Error("Desbloquea todos los contenedores antes de igualarlos.");
  }
  if (containers.some((entry) => !isFittableContainer(entry))) {
    throw Error("Todos los elementos de containers deben ser rectángulos plain o globos.");
  }
  if (containers.some((entry) => isContainerRotated(entry.rotation))) {
    throw Error("No se pueden igualar contenedores girados.");
  }

  const axis: FitContainerAxis = options.axis ?? "height";
  const match: FitContainerMatch = options.match ?? "height";
  const align: FitContainerAlign = options.align ?? "top";
  const measureChild = options.measureChild ?? ((entry: LayerData) => layerBounds(entry));

  // Paso 1: calcula el ajuste natural de cada contenedor alrededor de su propio contenido interior.
  const fitted = containers.map((container) => ({
    container,
    patch: fitContainerPatch(container, layers, {
      padding: options.padding,
      axis,
      measureChild,
    }),
  }));

  // Paso 2: toma la altura y/o el ancho máximos necesarios para que ningún contenido quede apretado.
  const matchHeight = match === "height" || match === "both";
  const matchWidth = match === "width" || match === "both";
  const maxHeight = Math.max(...fitted.map((entry) => entry.patch.height));
  const maxWidth = Math.max(...fitted.map((entry) => entry.patch.width ?? entry.container.width));

  return fitted.map(({ container, patch }) => {
    const nextHeight = matchHeight ? maxHeight : patch.height;
    const extraHeight = nextHeight - patch.height;
    let nextY = patch.y;
    if (extraHeight > 0) {
      if (align === "center") nextY = roundPx(patch.y - extraHeight / 2);
      else if (align === "bottom") nextY = roundPx(patch.y - extraHeight);
    }

    const baseWidth = patch.width ?? container.width;
    const nextWidth = matchWidth ? maxWidth : patch.width;
    let nextX = patch.x;
    if (matchWidth && nextWidth !== undefined && nextWidth > baseWidth && axis === "both" && patch.x !== undefined) {
      // Si axis ajustó también X, centra el ensanchamiento alrededor del bloque interior.
      nextX = roundPx(patch.x - (nextWidth - baseWidth) / 2);
    }

    return {
      id: container.id,
      patch: {
        ...(nextX !== undefined && { x: nextX }),
        y: nextY,
        ...(nextWidth !== undefined && { width: nextWidth }),
        height: nextHeight,
      },
    };
  });
}

/**
 * Resuelve la operación `fit-container` de una receta tanto en modo individual (`layer`)
 * como en modo grupal (`containers`), devolviendo los parches listos para aplicar a cada capa.
 */
export function resolveFitContainerOperation<TLayerRef>(
  layers: readonly LayerData[],
  change: {
    layer?: TLayerRef;
    containers?: readonly TLayerRef[];
    padding?: number;
    axis?: FitContainerAxis;
    match?: FitContainerMatch;
    align?: FitContainerAlign;
    layers?: readonly TLayerRef[];
  },
  resolveLayer: (ref: TLayerRef) => LayerData,
  measureChild: (layer: LayerData) => Bounds | null,
): ContainerGroupPatch[] {
  const hasSingle = change.layer !== undefined;
  const hasGroup = change.containers !== undefined;
  if (hasSingle === hasGroup) {
    throw Error(
      hasSingle
        ? "Indica solo layer o containers en fit-container, no ambos."
        : "Indica layer (un contenedor) o containers (dos o más contenedores) en fit-container.",
    );
  }
  if (hasGroup) {
    if (change.layers !== undefined) {
      throw Error("En modo grupal (containers), fit-container detecta el contenido de cada contenedor; omite layers.");
    }
    const containers = change.containers!.map((ref) => resolveLayer(ref));
    return fitContainerGroupPatches(containers, layers, {
      padding: change.padding,
      axis: change.axis,
      match: change.match,
      align: change.align,
      measureChild,
    });
  }
  if (change.match !== undefined || change.align !== undefined) {
    throw Error("Usa match y align solo junto con containers (dos o más contenedores).");
  }
  const target = resolveLayer(change.layer!);
  return [{
    id: target.id,
    patch: resolveFitContainerChange(target, layers, change, resolveLayer, measureChild),
  }];
}

/**
 * Decide si la selección múltiple en el Inspector puede mostrar y ejecutar el botón
 * «Igualar alto al contenido» para tarjetas o globos gemelos.
 */
export function planGroupCardFit(
  selectedLayers: readonly LayerData[],
  allLayers: readonly LayerData[],
  measureChild: (layer: LayerData) => Bounds | null = (entry) => layerBounds(entry),
): GroupCardFitPlan {
  if (selectedLayers.length < 2 || !selectedLayers.every(isFittableContainer)) {
    return { visible: false, disabled: true, targets: [] };
  }
  if (selectedLayers.some((entry) => entry.locked)) {
    return {
      visible: true,
      disabled: true,
      reason: "Desbloquea los contenedores seleccionados para igualarlos.",
      targets: [...selectedLayers],
    };
  }
  if (selectedLayers.some((entry) => isContainerRotated(entry.rotation))) {
    return {
      visible: true,
      disabled: true,
      reason: "No se pueden igualar contenedores girados.",
      targets: [...selectedLayers],
    };
  }
  const allHaveChildren = selectedLayers.every(
    (entry) => findContainerChildren(entry, allLayers, measureChild).length > 0,
  );
  if (!allHaveChildren) {
    return {
      visible: true,
      disabled: true,
      reason: "Cada contenedor necesita al menos una capa visible dentro.",
      targets: [...selectedLayers],
    };
  }
  return { visible: true, disabled: false, targets: [...selectedLayers] };
}
