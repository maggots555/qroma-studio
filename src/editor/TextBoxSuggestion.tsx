import { useMemo } from "react";
import type { LayerData } from "./model";
import { diagnoseTextShrink } from "./textFit";

/**
 * Muestra la recomendación del inspector cuando una capa de texto o distintivo se encoge para caber en su caja.
 * Distingue falta de alto, palabras demasiado anchas y saltos extra de renglón causados por el ancho.
 */
export function TextBoxSuggestion({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  // Espera la fuente del anuncio para que tanto el lienzo como el inspector midan con la misma tipografía.
  const diagnosis = useMemo(() => fontsReady ? diagnoseTextShrink(item) : null, [item, fontsReady]);
  if (!diagnosis) return null;
  if (diagnosis.cause === "wrap" && diagnosis.recommendedSameLinesBox) {
    const sizeOption = diagnosis.recommendedFontSize !== undefined
      ? ` o baja el tamaño a ${diagnosis.recommendedFontSize} px`
      : "";
    const fallbackHeight = diagnosis.recommendedBox
      ? ` (o ${diagnosis.recommendedBox.height} px de alto para ${diagnosis.requestedLines} renglones)`
      : "";
    return (
      <small>
        Al tamaño actual salta de {diagnosis.drawnLines} a {diagnosis.requestedLines} renglones. Para conservar{" "}
        {diagnosis.drawnLines}, usa {diagnosis.recommendedSameLinesBox.width} px de ancho{sizeOption}{fallbackHeight}.
      </small>
    );
  }
  const box = diagnosis.recommendedBox;
  if (!box) return null;
  return <small>
    {box.width > item.width ? `Para conservar el tamaño de letra, usa ${box.width} px de ancho y ${box.height} px de alto.`
      : `Para conservar el tamaño de letra, usa ${box.height} px de alto con el ancho actual.`}
  </small>;
}
