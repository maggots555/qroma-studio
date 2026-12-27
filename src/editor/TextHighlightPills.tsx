import { Shape } from "react-konva";
import {
  highlightPillRect,
  type TextHighlight,
  type TextLineBox,
} from "./textHighlight";

/**
 * Dibuja las pastillas de resaltado detrás de cada renglón no vacío de una capa de texto.
 * Vive como nodo hermano previo al texto para que el medidor de contraste lea este fondo real
 * al ocultar temporalmente las letras.
 * Cuando `clip` es `false` (texto que sí cabe en la caja), evita recortar el margen vertical (`padY`)
 * de la primera o última pastilla contra el borde de la capa para conservar sus esquinas redondeadas.
 */
export function TextHighlightPills({
  lines,
  fontSize,
  maxWidth,
  height,
  highlight,
  clip = false,
}: {
  lines: readonly TextLineBox[];
  fontSize: number;
  maxWidth: number;
  height: number;
  highlight: TextHighlight;
  clip?: boolean;
}) {
  const pills = lines
    .map((line) => highlightPillRect(line, fontSize, maxWidth))
    .filter((pill): pill is NonNullable<typeof pill> => pill !== null);
  if (!pills.length) return null;
  return (
    <Shape
      width={maxWidth}
      height={height}
      opacity={highlight.opacity}
      fill={highlight.color}
      listening={false}
      sceneFunc={(context, shape) => {
        context.save();
        if (clip) {
          // Solo recorta a la caja cuando el texto desborda, igual que el dibujo de las letras.
          context.beginPath();
          context.rect(0, 0, maxWidth, height);
          context.clip();
        }
        context.beginPath();
        for (const pill of pills) {
          context.roundRect(pill.x, pill.y, pill.width, pill.height, pill.radius);
        }
        context.fillShape(shape);
        context.restore();
      }}
    />
  );
}
