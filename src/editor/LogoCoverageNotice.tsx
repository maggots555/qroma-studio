import { useEffect, useState } from "react";
import type Konva from "konva";
import { logoCoverageWarnings, type LogoCoverageWarning } from "./logoCoverage";
import type { TemplateDocument } from "./model";
import { artworkNodeName, withRenderedScene } from "./Scene";

/** Muestra en la vista previa los mismos avisos de logo cubierto que recibe Gemini al medir. */
export function LogoCoverageNotice({ doc }: { doc: TemplateDocument }) {
  const [warnings, setWarnings] = useState<LogoCoverageWarning[]>([]);
  useEffect(() => {
    let current = true;
    setWarnings([]);
    // Un logo al frente de la pila no requiere abrir imágenes solo para medir su visibilidad.
    if (!doc.layers.some((layer, index) => layer.kind === "logo" && layer.visible && layer.opacity >= 0.5 &&
      doc.layers.slice(index + 1).some((cover) => cover.visible && cover.opacity >= 0.5))) return;
    const scale = Math.min(1, 640 / Math.max(doc.width, doc.height));
    void withRenderedScene(doc, (stage) => {
      const art = stage.findOne<Konva.Group>(`.${artworkNodeName}`);
      return art ? logoCoverageWarnings(doc, art) : [];
    }, scale).then((result) => {
      if (current) setWarnings(result);
    }).catch(() => {
      // La vista previa conserva su propio manejo de imágenes ausentes.
    });
    /** Descarta avisos de un documento que ya cambió o cuya vista previa se cerró. */
    return () => { current = false; };
  }, [doc]);
  if (!warnings.length) return null;
  return <ul aria-label="Avisos de visibilidad del logo">
    {warnings.map(({ index, coverIndex, layer, cover, coveredPercent }) => (
      <li key={`${index}:${coverIndex}`}>«{cover}» cubre aproximadamente el {coveredPercent} % del logo «{layer}».</li>
    ))}
  </ul>;
}
