import { useMemo } from "react";
import { defaultLineHeight } from "./designs";
import { detachedUnitWarnings, joinDetachedUnitInText } from "./detachedUnitWarning";
import { lineGlyphCollisionWarnings } from "./lineGlyphCollisionWarning";
import type { LayerData } from "./model";
import { orphanWordWarnings } from "./orphanWordWarning";
import { diagnoseTextShrink } from "./textFit";
import { localMeasuredLines } from "./textMeasure";
import { isTextRing } from "./textRing";

/**
 * Muestra la recomendación del inspector cuando una capa de texto o distintivo se encoge para caber en su caja,
 * separa una unidad/símbolo de su número entre renglones (`DETACHED_UNIT`) o deja una palabra huérfana corta.
 */
export function TextBoxSuggestion({ item, fontsReady, onApplyText }: {
  item: LayerData;
  fontsReady: boolean;
  onApplyText?: (text: string) => void;
}) {
  // Espera la fuente del anuncio para que tanto el lienzo como el inspector midan con la misma tipografía.
  const diagnosis = useMemo(() => fontsReady ? diagnoseTextShrink(item) : null, [item, fontsReady]);
  const measuredLines = useMemo(
    () => (fontsReady && !diagnosis ? localMeasuredLines(item) : []),
    [item, fontsReady, diagnosis],
  );
  const detached = useMemo(
    () => (measuredLines.length ? detachedUnitWarnings(item.name, 0, item.text, measuredLines)[0] ?? null : null),
    [item.name, item.text, measuredLines],
  );
  const orphan = useMemo(
    () => (measuredLines.length && !detached ? orphanWordWarnings(item.name, 0, item.text, measuredLines)[0] ?? null : null),
    [item.name, item.text, measuredLines, detached],
  );
  const glyphCollision = useMemo(
    () => (
      measuredLines.length && !detached && !isTextRing(item)
        ? lineGlyphCollisionWarnings(item.name, 0, measuredLines, {
          font: item.font,
          fontSize: item.fontSize,
          leading: item.design?.leading ?? defaultLineHeight,
        })[0] ?? null
        : null
    ),
    [item, measuredLines, detached],
  );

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

  if (detached) {
    return (
      <>
        <small>
          «{detached.pair}» quedó partido entre renglones. Únelo con espacio inseparable o ajusta el ancho.
        </small>
        {onApplyText && (
          <button
            type="button"
            className="full"
            onClick={() => onApplyText(joinDetachedUnitInText(item.text, detached.word))}
          >
            Unir «{detached.pair}»
          </button>
        )}
      </>
    );
  }

  if (orphan) {
    return (
      <small>
        La palabra «{orphan.text}» quedó sola en el último renglón. Prueba ajustar el ancho o el salto de línea.
      </small>
    );
  }
  if (glyphCollision) {
    return <small>{glyphCollision.hint}</small>;
  }
  return null;
}
