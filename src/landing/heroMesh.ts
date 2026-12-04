/**
 * Malla de puntos interactiva del hero de Qroma Studio.
 *
 * Combina tres movimientos suaves sobre un lienzo <canvas>:
 * 1. Cascada continua (caída vertical escalonada + oleaje diagonal a 45°).
 * 2. Ola radial alrededor del puntero con inercia exponencial (lerp).
 * 3. Ondas expansivas en anillo al recorrer el hero o pulsar zonas libres.
 *
 * Se pausa automáticamente al salir de pantalla o al ocultar la pestaña,
 * y dibuja un único cuadro quieto si el usuario activó prefers-reduced-motion.
 */

export interface HeroMeshOptions {
  /** Verdadero cuando el sistema solicita reducir animaciones. */
  reducedMotion: boolean;
  /** Verdadero cuando el dispositivo cuenta con puntero fino (ratón / trackpad). */
  finePointer: boolean;
}

/** Onda expansiva concéntrica que recorre la malla en píxeles del hero. */
interface MeshRipple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

/**
 * Inicializa la malla de puntos interactiva y sincroniza el spotlight difuso del hero.
 *
 * @param container Sección principal del hero que recibe los eventos de puntero.
 * @param canvas Elemento <canvas> donde se pintan los puntos.
 * @param light Capa opcional del spotlight difuso cuyas variables CSS --spot-x / --spot-y se actualizan con inercia.
 * @param options Preferencias de movimiento reducido y tipo de puntero.
 */
export function initHeroMesh(
  container: HTMLElement,
  canvas: HTMLCanvasElement,
  light: HTMLElement | null,
  options: HeroMeshOptions,
): void {
  const context = canvas.getContext("2d");
  if (!context) return;

  const { reducedMotion, finePointer } = options;

  // Mismo paso de 22 px que --landing-grid-size para enlazar visualmente con el resto de la portada.
  const spacing = 22;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let visible = true;
  let frameId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  // Coordenadas del puntero suavizadas con interpolación para que la luz y la ola fluyan sin saltos.
  const pointer = {
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    active: false,
    strength: 0,
  };

  // Arreglo circular corto (máximo 5 ondas activas) para mantener un costo constante por cuadro.
  const ripples: MeshRipple[] = [];
  let lastTrailAt = 0;

  /**
   * Ajusta el búfer del canvas al tamaño real del hero respetando la densidad de pantalla (hasta 2×).
   */
  function resize(): void {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context!.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Centra el punto de reposo del spotlight cuando el cursor todavía no entra al hero.
    if (!pointer.active) {
      pointer.x = pointer.targetX = width * 0.5;
      pointer.y = pointer.targetY = height * 0.34;
    }
    if (reducedMotion) drawFrame(0);
  }

  /**
   * Crea una onda expansiva en anillo desde una posición del hero en píxeles.
   *
   * @param x Coordenada horizontal relativa al hero (px).
   * @param y Coordenada vertical relativa al hero (px).
   * @param alpha Intensidad inicial de la onda entre 0 y 1.
   */
  function spawnRipple(x: number, y: number, alpha = 0.72): void {
    ripples.push({ x, y, radius: 14, alpha });
    if (ripples.length > 5) ripples.shift();
  }

  /**
   * Dibuja un cuadro completo de la malla combinando cascada, ola del cursor y anillos expansivos.
   *
   * @param timeSec Tiempo acumulado de animación en segundos.
   */
  function drawFrame(timeSec: number): void {
    const ctx = context!;
    ctx.clearRect(0, 0, width, height);

    const cols = Math.ceil(width / spacing) + 1;
    const rows = Math.ceil(height / spacing) + 1;
    const offsetX = (width - (cols - 1) * spacing) / 2;
    const offsetY = 10;

    for (let row = 0; row < rows; row += 1) {
      const baseY = offsetY + row * spacing;
      const ny = baseY / Math.max(1, height);

      for (let col = 0; col < cols; col += 1) {
        const baseX = offsetX + col * spacing;
        const nx = baseX / Math.max(1, width);

        // 1) Cascada vertical escalonada por columna + oleaje diagonal continuo (45°).
        const columnPhase = Math.sin(col * 0.42) * 1.45;
        const waterfall = Math.sin(ny * 6.2 - timeSec * 1.55 + columnPhase);
        const diagonalWave = Math.sin(nx * 5.2 + ny * 3.6 - timeSec * 1.15);
        const crossHarmonic = Math.sin(nx * 2.8 - ny * 2.1 - timeSec * 0.68);

        // Combinación ponderada: fluye hacia abajo en cascada y ondula de esquina a esquina.
        const ambient = waterfall * 0.44 + diagonalWave * 0.38 + crossHarmonic * 0.18;
        const ambientGlow = Math.max(0, ambient);

        let dx = reducedMotion ? 0 : diagonalWave * 1.25;
        let dy = reducedMotion ? 0 : ambient * 3.6;
        let energy = reducedMotion ? 0.08 : ambientGlow * 0.4;

        // 2) Ola interactiva alrededor del cursor: empuje radial suave + cresta sinusoidal.
        if (pointer.strength > 0.01 && !reducedMotion) {
          const vx = baseX - pointer.x;
          const vy = baseY - pointer.y;
          const dist = Math.hypot(vx, vy);
          if (dist < 220) {
            const falloff = Math.exp(-(dist * dist) / (2 * 84 * 84));
            const wave = Math.sin(dist * 0.052 - timeSec * 4.4) * 0.5 + 0.5;
            const push = falloff * pointer.strength * (7.2 + wave * 4.4);
            const inv = dist > 0.001 ? 1 / dist : 0;
            dx += vx * inv * push * 0.62;
            dy += vy * inv * push * 0.62 - falloff * pointer.strength * 4.2;
            energy = Math.min(1, energy + falloff * pointer.strength * (0.7 + wave * 0.28));
          }
        }

        // 3) Ondas expansivas en anillo disparadas al recorrer el hero o hacer clic.
        for (const ripple of ripples) {
          const rx = baseX - ripple.x;
          const ry = baseY - ripple.y;
          const rDist = Math.hypot(rx, ry);
          const band = Math.abs(rDist - ripple.radius);
          if (band < 60) {
            const ring = (1 - band / 60) * ripple.alpha;
            const inv = rDist > 0.001 ? 1 / rDist : 0;
            dx += rx * inv * ring * 6.8;
            dy += ry * inv * ring * 6.8 - ring * 2.8;
            energy = Math.min(1, energy + ring * 0.85);
          }
        }

        // Transición cromática del gris base hacia cian, azul y violeta de la paleta de Qroma.
        const radius = 1.0 + energy * 1.45;
        const alpha = 0.13 + energy * 0.55;
        const r = Math.round(146 - energy * 72 + nx * 52 * energy);
        const g = Math.round(158 + energy * 30 - nx * 46 * energy);
        const b = Math.round(180 + energy * 70);

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(baseX + dx, baseY + dy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /**
   * Avanza la simulación un paso con delta de tiempo acotado para evitar saltos tras cambiar de pestaña.
   *
   * @param now Marca de tiempo entregada por requestAnimationFrame (ms).
   */
  function tick(now: number): void {
    if (!visible || document.hidden) {
      frameId = 0;
      return;
    }

    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += dt;

    // Inercia exponencial: el cursor y el spotlight se deslizan con suavidad orgánica.
    const follow = 1 - Math.exp(-dt * 8.5);
    pointer.x += (pointer.targetX - pointer.x) * follow;
    pointer.y += (pointer.targetY - pointer.y) * follow;

    const targetStrength = pointer.active ? 1 : 0;
    pointer.strength += (targetStrength - pointer.strength) * (1 - Math.exp(-dt * 5.2));

    if (light && finePointer) {
      light.style.setProperty("--spot-x", `${pointer.x.toFixed(1)}px`);
      light.style.setProperty("--spot-y", `${pointer.y.toFixed(1)}px`);
    }

    // Expande y desvanece las ondas activas hasta eliminarlas cuando ya no son visibles.
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      ripples[i].radius += dt * 250;
      ripples[i].alpha *= Math.exp(-dt * 1.85);
      if (ripples[i].alpha < 0.02) ripples.splice(i, 1);
    }

    drawFrame(elapsed);
    frameId = window.requestAnimationFrame(tick);
  }

  /**
   * Arranca el bucle de animación solo cuando el hero está visible y la pestaña está activa.
   */
  function start(): void {
    if (reducedMotion || frameId || !visible || document.hidden) return;
    lastTime = performance.now();
    frameId = window.requestAnimationFrame(tick);
  }

  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  if (reducedMotion) return;

  if (finePointer) {
    container.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointer.targetX = x;
      pointer.targetY = y;
      if (!pointer.active) {
        pointer.x = x;
        pointer.y = y;
        pointer.active = true;
      }

      // Estela de onda sutil al desplazar el ratón por el hero.
      const now = performance.now();
      if (now - lastTrailAt > 360) {
        lastTrailAt = now;
        spawnRipple(x, y, 0.32);
      }
    });

    container.addEventListener("pointerleave", () => {
      pointer.active = false;
    });
  }

  container.addEventListener("pointerdown", (event) => {
    // Dispara una ola clara al pulsar zonas vacías sin interferir con botones ni enlaces.
    if ((event.target as HTMLElement | null)?.closest("a, button")) return;
    const rect = container.getBoundingClientRect();
    spawnRipple(event.clientX - rect.left, event.clientY - rect.top, 0.78);
  });

  if ("IntersectionObserver" in window) {
    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        visible = Boolean(entries[0]?.isIntersecting);
        if (visible) start();
      },
      { threshold: 0.01 },
    );
    visibilityObserver.observe(container);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && visible) start();
  });

  start();
}
