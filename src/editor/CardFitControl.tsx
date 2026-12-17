import { useMemo } from "react";
import { analyzeCardContainer, fitContainerPatch } from "./containerFit";
import type { LayerData } from "./model";
import { localMeasuredTextBounds } from "./textMeasure";

/**
 * Control del inspector para tarjetas rectangulares `plain` que envuelven texto u otras capas:
 * muestra los márgenes verticales actuales (arriba y abajo) y ofrece un botón de un clic para
 * ajustar la altura de la tarjeta con márgenes simétricos usando el mismo motor que `fit-container`.
 */
export function CardFitControl({
  item,
  layers,
  fontsReady = false,
  change,
}: {
  item: LayerData;
  layers?: readonly LayerData[];
  fontsReady?: boolean;
  change: (patch: Partial<LayerData>) => void;
}) {
  const analysis = useMemo(() => {
    if (!layers) return null;
    // Cuando las fuentes del anuncio están listas, mide los renglones reales del texto y no la caja vacía sobrante.
    return analyzeCardContainer(item, layers, {
      measureChild: fontsReady ? localMeasuredTextBounds : undefined,
    });
  }, [item, layers, fontsReady]);

  if (!analysis || !layers) return null;

  /** Ajusta Y y altura de la tarjeta alrededor del contenido interior respetando `design.padding` o el margen superior. */
  function fitToContent() {
    if (!layers || item.locked) return;
    const patch = fitContainerPatch(item, layers, {
      axis: "height",
      measureChild: fontsReady ? localMeasuredTextBounds : undefined,
    });
    change(patch);
  }

  const topPx = Math.round(analysis.margins.top);
  const bottomPx = Math.round(analysis.margins.bottom);
  const explicitPadding = item.design?.padding;

  return (
    <>
      <button type="button" className="full" disabled={item.locked} onClick={fitToContent}>
        Ajustar tarjeta al contenido
      </button>
      <small>
        Márgenes actuales: arriba {topPx} px · abajo {bottomPx} px.{" "}
        {explicitPadding && explicitPadding > 0
          ? `Usa el relleno interior (${explicitPadding} px) arriba y abajo.`
          : "Iguala el margen inferior al superior alrededor del contenido."}
      </small>
    </>
  );
}
