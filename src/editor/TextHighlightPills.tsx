import { Shape } from "react-konva";
import {
  highlightPillRect,
  type TextHighlight,
  type TextLineBox,
} from "./textHighlight";
import { decorationRevealFraction } from "./wordTextReveal";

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
  revealProgress = 1,
}: {
  lines: readonly TextLineBox[];
  fontSize: number;
  maxWidth: number;
  height: number;
  highlight: TextHighlight;
  clip?: boolean;
  /** Fracción `0..1` del barrido izquierda → derecha cuando `textReveal: "highlight"` está activo. */
  revealProgress?: number;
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
        for (let idx = 0; idx < pills.length; idx += 1) {
          const pill = pills[idx]!;
          const frac = revealProgress < 1 ? decorationRevealFraction(idx, pills.length, revealProgress) : 1;
          if (frac <= 0.005) continue;
          const drawnW = pill.width * frac;
          context.roundRect(pill.x, pill.y, drawnW, pill.height, Math.min(pill.radius, drawnW / 2));
        }
        context.fillShape(shape);
        context.restore();
      }}
    />
  );
}
