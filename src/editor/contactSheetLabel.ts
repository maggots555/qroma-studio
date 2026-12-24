/**
 * Utilidades puras para ajustar y envolver identificadores de recursos en las hojas de contacto
 * del catálogo sin cortar palabras ni ocultar el nombre completo de garabatos o recortes largos.
 */

/** Trunca una cadena con puntos suspensivos para que no rebase `maxWidth`. */
export function ellipsizeContactLabel(
  text: string,
  measureWidth: (value: string) => number,
  maxWidth: number,
): string {
  const ellipsis = "…";
  if (measureWidth(text) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && measureWidth(text.slice(0, cut) + ellipsis) > maxWidth) {
    cut -= 1;
  }
  return text.slice(0, cut) + ellipsis;
}

/**
 * Envuelve un identificador largo en 1 o 2 renglones equilibrados para la hoja de contacto.
 * Prioriza cortar justo después de un guión (`-`), guión bajo (`_`) o espacio cercano al centro,
 * para que IDs como `studio-garabato-monito-temporizador` se lean completos sin partir palabras.
 */
export function wrapContactLabel(
  text: string,
  measureWidth: (value: string) => number,
  maxWidth: number,
): string[] {
  if (measureWidth(text) <= maxWidth) return [text];
  const center = Math.floor(text.length / 2);
  let bestIndex = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  // Evalúa cortes naturales después de separadores equilibrando ambos renglones dentro de maxWidth.
  for (let i = 1; i < text.length - 1; i += 1) {
    const ch = text[i - 1];
    if (ch !== "-" && ch !== "_" && ch !== " ") continue;
    const left = text.slice(0, i).trimEnd();
    const right = text.slice(i).trimStart();
    if (!left || !right) continue;
    const leftW = measureWidth(left);
    const rightW = measureWidth(right);
    const overflow = Math.max(0, leftW - maxWidth) + Math.max(0, rightW - maxWidth);
    const balance = Math.abs(i - center);
    const score = overflow * 10 + balance;
    if (score < bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  const splitAt = bestIndex > 0 ? bestIndex : Math.max(1, center);
  const first = text.slice(0, splitAt).trimEnd();
  const second = text.slice(splitAt).trimStart();
  return [
    ellipsizeContactLabel(first, measureWidth, maxWidth),
    ellipsizeContactLabel(second, measureWidth, maxWidth),
  ];
}

/**
 * Dibuja el identificador centrado bajo una miniatura: intenta primero una sola línea (11 a 9 px),
 * luego 2 renglones equilibrados (10 a 9 px) y solo recorta con `…` como último recurso.
 */
export function drawFittedContactLabel(
  context: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
) {
  const family = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  const measureWidth = (value: string) => context.measureText(value).width;
  for (const size of [11, 10, 9]) {
    context.font = `600 ${size}px ${family}`;
    if (measureWidth(text) <= maxWidth) {
      context.fillText(text, centerX, centerY);
      return;
    }
  }
  // En dos renglones prioriza el mayor tamaño donde ambas líneas quepan sin truncarse.
  for (const size of [10, 9]) {
    context.font = `600 ${size}px ${family}`;
    const lines = wrapContactLabel(text, measureWidth, maxWidth);
    if (lines.every((line) => !line.endsWith("…"))) {
      const lineStep = size + 3;
      const topY = centerY - ((lines.length - 1) * lineStep) / 2;
      lines.forEach((line, idx) => context.fillText(line, centerX, topY + idx * lineStep));
      return;
    }
  }
  context.font = `600 9px ${family}`;
  const lines = wrapContactLabel(text, measureWidth, maxWidth);
  const lineStep = 12;
  const topY = centerY - ((lines.length - 1) * lineStep) / 2;
  lines.forEach((line, idx) => context.fillText(line, centerX, topY + idx * lineStep));
}
