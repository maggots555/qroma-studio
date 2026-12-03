import { useMemo } from "react";
import type { LayerData } from "./model";
import { recommendTextBox } from "./textFit";

/** Indica qué ancho o alto dar a la caja para conservar el tamaño de letra del inspector. */
export function TextBoxSuggestion({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  // Espera la fuente del anuncio para que tanto el lienzo como el inspector midan con la misma tipografía.
  const box = useMemo(() => fontsReady ? recommendTextBox(item) : null, [item, fontsReady]);
  if (!box) return null;
  return <small>
    {box.width > item.width ? `Para conservar el tamaño de letra, usa ${box.width} px de ancho y ${box.height} px de alto.`
      : `Para conservar el tamaño de letra, usa ${box.height} px de alto con el ancho actual.`}
  </small>;
}
