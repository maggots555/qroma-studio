import { Shape } from "react-konva";
import {
  highlightPillRect,
  type TextHighlight,
  type TextLineBox,
} from "./textHighlight";
import { decorationRevealFraction } from "./wordTextReveal";

/** Estado animado de una pastilla de renglón durante `textReveal`. */
export type HighlightPillRevealState = {
  /** Fracción visible del ancho de la pastilla (`0..1`). */
  frac: number;
  /** Factor de opacidad relativo (`0..1`) que se multiplica con la opacidad heredada del contexto. */
  alpha: number;
  /** Desplazamiento vertical en píxeles para acompañar la entrada del renglón. */
  offsetY: number;
};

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
  pillStateFor,
}: {
  lines: readonly TextLineBox[];
  fontSize: number;
  maxWidth: number;
  height: number;
  highlight: TextHighlight;
  clip?: boolean;
  /** Fracción `0..1` del barrido izquierda → derecha cuando `textReveal: "highlight"` está activo. */
  revealProgress?: number;
  /**
   * Resolutor opcional por renglón para sincronizar las pastillas con `words`, `lines`,
   * `maskUp`, `typewriter` o `highlight` sin que aparezcan antes que su texto.
   */
  pillStateFor?: (lineIndex: number, pillIndex: number, totalPills: number) => HighlightPillRevealState;
}) {
  const pills = lines
    .map((line, lineIndex) => {
      const rect = highlightPillRect(line, fontSize, maxWidth);
      return rect ? { ...rect, lineIndex } : null;
    })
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
        // Conserva la opacidad compuesta (capa × animación × highlight.opacity) al modular cada pastilla.
        const baseAlpha = (context._context as CanvasRenderingContext2D).globalAlpha ?? 1;
        for (let idx = 0; idx < pills.length; idx += 1) {
          const pill = pills[idx]!;
          const state = pillStateFor
            ? pillStateFor(pill.lineIndex, idx, pills.length)
            : {
                frac: revealProgress < 1 ? decorationRevealFraction(idx, pills.length, revealProgress) : 1,
                alpha: 1,
                offsetY: 0,
              };
          if (state.frac <= 0.005 || state.alpha <= 0.005) continue;
          const drawnW = pill.width * state.frac;
          context.save();
          context.setAttr("globalAlpha", baseAlpha * state.alpha);
          context.beginPath();
          context.roundRect(pill.x, pill.y + state.offsetY, drawnW, pill.height, Math.min(pill.radius, drawnW / 2));
          context.fillShape(shape);
          context.restore();
        }
        context.restore();
      }}
    />
  );
}
