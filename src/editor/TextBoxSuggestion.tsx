import { useMemo } from "react";
import type { LayerData } from "./model";
import { orphanWordWarnings } from "./orphanWordWarning";
import { diagnoseTextShrink } from "./textFit";
import { localMeasuredLines } from "./textMeasure";

/**
 * Muestra la recomendación del inspector cuando una capa de texto o distintivo se encoge para caber en su caja
 * o deja una palabra huérfana corta en el último renglón de un párrafo envuelto.
 */
export function TextBoxSuggestion({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  // Espera la fuente del anuncio para que tanto el lienzo como el inspector midan con la misma tipografía.
  const diagnosis = useMemo(() => fontsReady ? diagnoseTextShrink(item) : null, [item, fontsReady]);
  const orphan = useMemo(() => {
    if (!fontsReady || diagnosis) return null;
    const lines = localMeasuredLines(item);
    return orphanWordWarnings(item.name, 0, item.text, lines)[0] ?? null;
  }, [item, fontsReady, diagnosis]);

  if (diagnosis) {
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

  if (orphan) {
    return (
      <small>
        La palabra «{orphan.text}» quedó sola en el último renglón. Prueba ajustar el ancho o el salto de línea.
      </small>
    );
  }
  return null;
}
