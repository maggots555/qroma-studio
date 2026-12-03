/**
 * Quita en la máscara los píxeles claros o casi transparentes conectados con el borde de la foto.
 * La tolerancia regula cuánta diferencia de brillo y de color acepta. Al recorrer solo vecinos conectados,
 * conserva los detalles blancos encerrados dentro del producto y los píxeles de la foto original.
 */
export function removeLight(
  pixels: ImageData,
  mask: ImageData,
  tolerance: number,
) {
  const { width: w, height: h, data } = pixels;
  const visited = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let head = 0,
    tail = 0;
  /** Examina un píxel una sola vez y lo agrega al recorrido si puede formar parte del fondo. */
  function add(i: number) {
    if (visited[i]) return;
    visited[i] = 1;
    const j = i * 4;
    const min = Math.min(data[j], data[j + 1], data[j + 2]),
      max = Math.max(data[j], data[j + 1], data[j + 2]);
    if (
      data[j + 3] < 16 ||
      (min >= 255 - tolerance && max - min <= tolerance)
    ) {
      queue[tail++] = i;
      mask.data[j + 3] = 0;
    }
  }
  // Empezamos por los cuatro bordes y avanzamos por vecinos para preservar los detalles blancos rodeados de color.
  for (let x = 0; x < w; x++) {
    add(x);
    add((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    add(y * w);
    add(y * w + w - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    if (i % w) add(i - 1);
    if (i % w < w - 1) add(i + 1);
    if (i >= w) add(i - w);
    if (i + w < w * h) add(i + w);
  }
}

/** Copia un byte de transparencia por píxel para guardar un paso del historial de retoque. */
export function captureMask(pixels: ImageData): Uint8Array {
  const alpha = new Uint8Array(pixels.width * pixels.height);
  // La máscara se aplica por transparencia. Guardar el color de cada píxel cuadruplicaría el tamaño del historial.
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels.data[i * 4 + 3];
  return alpha;
}

/** Reconstruye una máscara blanca con la transparencia exacta de un paso anterior. */
export function restoreMask(ctx: CanvasRenderingContext2D, alpha: Uint8Array) {
  const pixels = ctx.createImageData(ctx.canvas.width, ctx.canvas.height);
  // La máscara puede haber tenido otros colores, pero el lienzo solo usa su canal de transparencia.
  pixels.data.fill(255);
  for (let i = 0; i < alpha.length; i++) pixels.data[i * 4 + 3] = alpha[i];
  ctx.putImageData(pixels, 0, 0);
}
