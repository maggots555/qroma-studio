/**
 * Movimiento de la galería «Siete mundos» de la portada (sin React ni dependencias).
 *
 * El HTML ya trae todas las láminas; este módulo solo decide cuál se ve. El cambio automático
 * lo marca la animación CSS del segmento activo: cuando termina de llenarse (`animationend`),
 * se pasa a la siguiente lámina. Así el tiempo vive en un solo lugar (`--mundos-ms` en el CSS).
 */

/** Preferencias del dispositivo que cambian cómo se mueve la galería. */
export interface ShowcaseOptions {
  /** `true` si la persona pidió menos movimiento: sin cambio automático ni inclinación 3D. */
  reducedMotion: boolean;
  /** `true` si hay un ratón o trackpad preciso: activa la inclinación y el brillo que siguen al puntero. */
  finePointer: boolean;
}

/** Distancia mínima en píxeles que debe recorrer un dedo para contar como deslizamiento. */
const swipeThreshold = 40;

/**
 * Conecta la galería: flechas, teclado, deslizamiento, miniaturas, panorámica y cambio automático.
 *
 * @param root Sección `[data-mundos]` con todas las láminas ya pintadas.
 * @param options Preferencias de movimiento y tipo de puntero del dispositivo.
 */
export function initShowcase(root: HTMLElement, options: ShowcaseOptions): void {
  const stage = root.querySelector<HTMLElement>("[data-mundos-stage]");
  const slides = Array.from(root.querySelectorAll<HTMLElement>("[data-mundos-slide]"));
  const details = Array.from(root.querySelectorAll<HTMLElement>("[data-mundos-detail]"));
  const segments = Array.from(root.querySelectorAll<HTMLElement>("[data-mundos-seg]"));
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-mundos-thumb]"));
  const counter = root.querySelector<HTMLElement>("[data-mundos-counter]");
  const info = root.querySelector<HTMLElement>("[data-mundos-info]");
  const playButton = root.querySelector<HTMLButtonElement>("[data-mundos-play]");
  const panoButton = root.querySelector<HTMLButtonElement>("[data-mundos-pano]");
  const rail = root.querySelector<HTMLElement>("[data-mundos-rail]");
  if (!stage || slides.length === 0) return;

  const total = slides.length;
  let current = 0;
  // `autoplay` es la decisión de la persona (botón de pausa); `hold` es una pausa temporal
  // mientras el puntero está encima o la sección no se ve en pantalla.
  let autoplay = !options.reducedMotion;
  let hovering = false;
  let offscreen = true;
  let pageHidden = document.hidden;

  /**
   * Muestra la lámina pedida y sincroniza ficha, segmentos, miniaturas, contador y brillo de fondo.
   *
   * @param index Posición deseada; si se sale del rango, da la vuelta (después de la 7 sigue la 1).
   * @param fromUser `true` si lo pidió la persona: entonces la ficha se anuncia a lectores de pantalla.
   */
  function show(index: number, fromUser: boolean): void {
    // Módulo positivo para que «anterior» desde la primera lleve a la última.
    const next = ((index % total) + total) % total;
    const direction = next >= current ? "forward" : "back";
    current = next;
    stage?.setAttribute("data-direction", direction);

    slides.forEach((slide, i) => {
      const active = i === current;
      slide.dataset.active = String(active);
      slide.setAttribute("aria-hidden", String(!active));
    });
    details.forEach((detail, i) => {
      detail.hidden = i !== current;
    });
    // Segmentos: los anteriores quedan llenos, el actual se llena con el tiempo y los siguientes vacíos.
    segments.forEach((segment, i) => {
      segment.dataset.state = i < current ? "done" : i === current ? "active" : "next";
      // Reinicia la animación del segmento activo para que vuelva a contar desde cero.
      const fill = segment.firstElementChild as HTMLElement | null;
      if (fill && i === current) {
        fill.style.animation = "none";
        void fill.offsetWidth;
        fill.style.animation = "";
      }
    });
    thumbs.forEach((thumb, i) => thumb.setAttribute("aria-current", String(i === current)));
    if (counter) {
      counter.textContent = `${String(current + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
    }
    // El brillo de fondo toma los colores de la lámina; @property en el CSS hace la transición suave.
    const slide = slides[current];
    if (slide.dataset.glowA) root.style.setProperty("--mundo-a", slide.dataset.glowA);
    if (slide.dataset.glowB) root.style.setProperty("--mundo-b", slide.dataset.glowB);
    // Solo se anuncia el cambio si lo pidió la persona; el cambio automático sería ruido constante.
    info?.setAttribute("aria-live", fromUser ? "polite" : "off");
  }

  /** Refleja en el DOM si el cambio automático corre, está pausado un momento o apagado. */
  function syncPlayback(): void {
    root.dataset.autoplay = autoplay ? "on" : "off";
    root.dataset.hold = hovering || offscreen || pageHidden ? "true" : "false";
    if (playButton) {
      playButton.setAttribute("aria-pressed", String(autoplay));
      playButton.setAttribute("aria-label", autoplay ? "Pausar el cambio automático" : "Reanudar el cambio automático");
    }
  }

  /**
   * Navegación pedida por la persona: cambia de lámina y apaga el cambio automático
   * para que no le quite la lámina que está mirando.
   *
   * @param index Lámina a mostrar.
   */
  function goByUser(index: number): void {
    autoplay = false;
    syncPlayback();
    show(index, true);
  }

  // Cuando el segmento activo termina de llenarse, avanza solo (si el cambio automático sigue encendido).
  for (const segment of segments) {
    segment.firstElementChild?.addEventListener("animationend", () => {
      if (autoplay && segment.dataset.state === "active") show(current + 1, false);
    });
  }

  root.querySelector("[data-mundos-prev]")?.addEventListener("click", () => goByUser(current - 1));
  root.querySelector("[data-mundos-next]")?.addEventListener("click", () => goByUser(current + 1));
  thumbs.forEach((thumb, i) => thumb.addEventListener("click", () => goByUser(i)));

  playButton?.addEventListener("click", () => {
    autoplay = !autoplay;
    syncPlayback();
    // Al reanudar se reinicia el segmento actual para que cuente un ciclo completo.
    if (autoplay) show(current, false);
  });

  // Panorámica: quita el espacio entre miniaturas para que los adornos de los bordes se unan.
  panoButton?.addEventListener("click", () => {
    const next = panoButton.getAttribute("aria-pressed") !== "true";
    panoButton.setAttribute("aria-pressed", String(next));
    if (rail) rail.dataset.pano = next ? "on" : "off";
  });

  // Teclado: flechas izquierda/derecha cuando el escenario tiene el foco.
  stage.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") goByUser(current + 1);
    else if (event.key === "ArrowLeft") goByUser(current - 1);
    else return;
    event.preventDefault();
  });

  // Deslizamiento con el dedo: solo cuenta el movimiento horizontal claro (el vertical sigue siendo scroll).
  let startX = 0;
  let startY = 0;
  stage.addEventListener("pointerdown", (event) => {
    startX = event.clientX;
    startY = event.clientY;
  });
  stage.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse") return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.abs(dx) < swipeThreshold || Math.abs(dx) < Math.abs(dy)) return;
    goByUser(current + (dx < 0 ? 1 : -1));
  });

  // Pausa temporal mientras el puntero o el foco están sobre el escenario (para mirar con calma).
  stage.addEventListener("pointerenter", () => {
    hovering = true;
    syncPlayback();
  });
  stage.addEventListener("pointerleave", () => {
    hovering = false;
    syncPlayback();
    stage.style.setProperty("--tilt-x", "0deg");
    stage.style.setProperty("--tilt-y", "0deg");
  });

  // Inclinación 3D contenida (máx. ±4°) y brillo que sigue al ratón, igual de sutil que en el hero.
  if (options.finePointer && !options.reducedMotion) {
    stage.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = stage.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = (event.clientY - rect.top) / rect.height;
      stage.style.setProperty("--tilt-y", `${((nx - 0.5) * 8).toFixed(2)}deg`);
      stage.style.setProperty("--tilt-x", `${((0.5 - ny) * 6).toFixed(2)}deg`);
      stage.style.setProperty("--glare-x", `${(nx * 100).toFixed(1)}%`);
      stage.style.setProperty("--glare-y", `${(ny * 100).toFixed(1)}%`);
    });
  }

  // Solo corre el reloj cuando la galería se ve: no avanza láminas que nadie está mirando.
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) offscreen = !entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0.35 },
    );
    observer.observe(stage);
  } else {
    offscreen = false;
  }
  document.addEventListener("visibilitychange", () => {
    // Pestaña en segundo plano: también se pausa, sin perder si la sección estaba a la vista.
    pageHidden = document.hidden;
    syncPlayback();
  });

  syncPlayback();
  show(0, false);
}
