/**
 * Matemática pura para el modo bucle perfecto (`doc.motion.loop: true`).
 *
 * Permite que los efectos periódicos (`float`, `pulse`, `sway`, `spinSlow`, `shimmer`,
 * `nudge`, `marquee` y `ambientBackground`: `breathe`, `drift`, `flow`) completen un número
 * entero exacto de ciclos dentro de la duración del clip, cerrando en fase exacta (`0.000°`
 * y `0.000 px` de error) al pasar del último cuadro al primero en GIFs o Reels en bucle.
 */

/**
 * Ajusta la duración de un ciclo periódico `nominalCycleMs` para que quepa un número entero
 * exacto de veces dentro de `spanMs` cuando `loopEnabled` está activo.
 * Si `loopEnabled` es `false` o faltan medidas positivas, devuelve `nominalCycleMs` intacto.
 */
export function harmonicCycleMs(
  nominalCycleMs: number,
  spanMs: number | undefined,
  loopEnabled: boolean,
): number {
  if (!loopEnabled || !(nominalCycleMs > 0) || spanMs === undefined || !Number.isFinite(spanMs) || !(spanMs > 0)) {
    return nominalCycleMs;
  }
  const cycles = Math.max(1, Math.round(spanMs / nominalCycleMs));
  return spanMs / cycles;
}

/**
 * Ajusta la duración bruta de un clip animado al múltiplo entero más cercano del ciclo
 * periódico dominante (`dominantCycleMs`), acotado entre `minMs` y `maxMs`.
 * Así la velocidad percibida de las ondas casi no cambia al activar `loop: true`.
 */
export function resolveSeamlessLoopDurationMs(
  rawDurationMs: number,
  dominantCycleMs: number,
  minMs: number,
  maxMs: number,
): number {
  const safeMin = Math.max(500, Math.round(minMs));
  const safeMax = Math.max(safeMin, Math.round(maxMs));
  const clampedRaw = Math.min(safeMax, Math.max(safeMin, Math.round(rawDurationMs)));
  if (!(dominantCycleMs > 0) || !Number.isFinite(dominantCycleMs)) return clampedRaw;

  // Busca el múltiplo entero >= 1 más cercano a `clampedRaw` sin rebasar `safeMax`.
  const maxCycles = Math.max(1, Math.floor(safeMax / dominantCycleMs));
  const minCycles = Math.max(1, Math.ceil(safeMin / dominantCycleMs));
  const idealCycles = Math.max(minCycles, Math.min(maxCycles, Math.round(clampedRaw / dominantCycleMs)));
  const snapped = Math.round(idealCycles * dominantCycleMs);
  return Math.min(safeMax, Math.max(safeMin, snapped));
}
