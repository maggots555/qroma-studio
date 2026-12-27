/**
 * Interactividad del visor de presentaciones 16:9 de la portada (sin React ni dependencias).
 *
 * A diferencia de la galería «Siete mundos», este visor inicia **pausado** para que la persona
 * lea cada lámina con datos y diagramas a su propio ritmo. Además ofrece dos vistas:
 * - Proyector 16:9 (una lámina grande con flechas, barra segmentada y pantalla completa).
 * - Cuadrícula 12 (tablero tipo clasificador que deja ver de golpe el ritmo oscuro/claro).
 */

/** Preferencias del navegador que determinan si se activan animaciones y autoavance. */
export interface DeckViewerOptions {
  /** `true` si la persona pidió menos movimiento en su sistema operativo. */
  reducedMotion: boolean;
}

/** Distancia mínima horizontal (px) para reconocer un deslizamiento táctil entre láminas. */
const swipeThreshold = 40;

/**
 * Formatea una posición (0, 1, 2…) al formato «01», «02»… que usan los contadores de láminas.
 *
 * @param index Índice empezando en cero.
 * @returns Cadena de dos dígitos empezando en «01».
 */
function formatSlideNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/**
 * Inicializa el visor de presentaciones sobre la sección `[data-deck]`.
 * Conecta navegación por botones, miniaturas, cuadrícula, teclado, gesto táctil,
 * reproducción automática opcional y diálogo nativo de pantalla completa.
 *
 * @param root Elemento `<section data-deck>` generado por `LandingDeck.astro`.
 * @param options Preferencias de accesibilidad y movimiento del usuario.
 */
export function initDeckViewer(root: HTMLElement, options: DeckViewerOptions): void {
  const stage = root.querySelector<HTMLElement>("[data-deck-stage]");
  const slides = Array.from(root.querySelectorAll<HTMLElement>("[data-deck-slide]"));
  const details = Array.from(root.querySelectorAll<HTMLElement>("[data-deck-detail]"));
  const segments = Array.from(root.querySelectorAll<HTMLElement>("[data-deck-seg]"));
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-deck-thumb]"));
  const sorterCards = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-deck-card]"));
  const counter = root.querySelector<HTMLElement>("[data-deck-counter]");
  const info = root.querySelector<HTMLElement>("[data-deck-info]");
  const playButton = root.querySelector<HTMLButtonElement>("[data-deck-play]");
  const viewButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-deck-view-btn]"));
  const fullscreenBtn = root.querySelector<HTMLButtonElement>("[data-deck-fullscreen]");
  const dialog = root.querySelector<HTMLDialogElement>("[data-deck-dialog]");
  const dialogImg = root.querySelector<HTMLImageElement>("[data-deck-dialog-img]");
  const dialogCounter = root.querySelector<HTMLElement>("[data-deck-dialog-counter]");
  const dialogCaption = root.querySelector<HTMLElement>("[data-deck-dialog-caption]");
  if (!stage || slides.length === 0) return;

  const total = slides.length;
  let current = 0;
  // Inicia pausado por defecto para que el lector explore diagramas y tablas sin prisas.
  let autoplay = false;
  let viewMode: "stage" | "grid" = "stage";
  let hovering = false;
  let offscreen = true;
  let pageHidden = document.hidden;

  /**
   * Actualiza la lámina visible en el proyector, la ficha inferior, los segmentos,
   * las miniaturas, el halo de color y (si está abierto) el diálogo de pantalla completa.
   *
   * @param index Posición deseada; se ajusta con módulo para ciclar entre 1 y 12.
   * @param fromUser `true` cuando lo pidió la persona (activa aviso `aria-live` y pausa autoavance).
   */
  function show(index: number, fromUser: boolean): void {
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
    segments.forEach((segment, i) => {
      segment.dataset.state = i < current ? "done" : i === current ? "active" : "next";
      // Reinicia la animación CSS del tramo activo para contar siempre una duración completa.
      const fill = segment.firstElementChild as HTMLElement | null;
      if (fill && i === current) {
        fill.style.animation = "none";
        void fill.offsetWidth;
        fill.style.animation = "";
      }
    });
    thumbs.forEach((thumb, i) => thumb.setAttribute("aria-current", String(i === current)));
    sorterCards.forEach((card, i) => card.setAttribute("aria-current", String(i === current)));

    const label = `${formatSlideNumber(current)} / ${formatSlideNumber(total - 1)}`;
    if (counter) counter.textContent = label;

    const activeSlide = slides[current];
    if (activeSlide.dataset.glowA) root.style.setProperty("--deck-a", activeSlide.dataset.glowA);
    if (activeSlide.dataset.glowB) root.style.setProperty("--deck-b", activeSlide.dataset.glowB);
    info?.setAttribute("aria-live", fromUser ? "polite" : "off");

    // Sincroniza la imagen y el pie del diálogo de pantalla completa cuando existe.
    if (dialogImg) {
      const img = activeSlide.querySelector("img");
      if (img) {
        dialogImg.src = img.currentSrc || img.src;
        dialogImg.alt = img.alt;
      }
    }
    if (dialogCounter) dialogCounter.textContent = label;
    if (dialogCaption) dialogCaption.textContent = activeSlide.dataset.title || "";
  }

  /** Refleja en atributos `data-*` y en el botón de reproducción el estado actual del autoavance. */
  function syncPlayback(): void {
    const isPaused = hovering || offscreen || pageHidden || viewMode === "grid";
    root.dataset.autoplay = autoplay ? "on" : "off";
    root.dataset.hold = isPaused ? "true" : "false";
    if (playButton) {
      playButton.setAttribute("aria-pressed", String(autoplay));
      playButton.setAttribute(
        "aria-label",
        autoplay ? "Pausar avance automático" : "Activar avance automático",
      );
    }
  }

  /**
   * Alterna entre el proyector de una sola lámina y la cuadrícula de las 12 diapositivas.
   *
   * @param next Vista que debe quedar visible (`"stage"` o `"grid"`).
   */
  function setView(next: "stage" | "grid"): void {
    viewMode = next;
    root.dataset.view = next;
    viewButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.deckViewBtn === next));
    });
    if (next === "grid") autoplay = false;
    syncPlayback();
  }

  /** Cambia de lámina por acción directa del usuario y apaga el avance automático. */
  function goByUser(index: number): void {
    autoplay = false;
    syncPlayback();
    show(index, true);
  }

  /** Abre el diálogo nativo de pantalla completa sincronizado con la lámina actual. */
  function openFullscreen(): void {
    if (!dialog || dialog.open) return;
    autoplay = false;
    syncPlayback();
    show(current, true);
    dialog.showModal();
  }

  // Avanza cuando termina la barra de progreso si el usuario activó el avance automático.
  for (const segment of segments) {
    segment.firstElementChild?.addEventListener("animationend", () => {
      if (autoplay && segment.dataset.state === "active") show(current + 1, false);
    });
  }

  root.querySelector("[data-deck-prev]")?.addEventListener("click", () => goByUser(current - 1));
  root.querySelector("[data-deck-next]")?.addEventListener("click", () => goByUser(current + 1));
  thumbs.forEach((thumb, i) => thumb.addEventListener("click", () => {
    setView("stage");
    goByUser(i);
  }));
  sorterCards.forEach((card, i) => card.addEventListener("click", () => {
    setView("stage");
    goByUser(i);
    stage.focus();
  }));

  viewButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.deckViewBtn === "grid" ? "grid" : "stage";
      setView(target);
    });
  });

  playButton?.addEventListener("click", () => {
    if (options.reducedMotion) return;
    if (viewMode === "grid") setView("stage");
    autoplay = !autoplay;
    syncPlayback();
    if (autoplay) show(current, false);
  });

  fullscreenBtn?.addEventListener("click", openFullscreen);

  // Controles del diálogo de pantalla completa (incluye clic en el fondo oscuro para cerrar).
  if (dialog) {
    root.querySelector("[data-deck-dialog-close]")?.addEventListener("click", () => dialog.close());
    root.querySelector("[data-deck-dialog-prev]")?.addEventListener("click", () => goByUser(current - 1));
    root.querySelector("[data-deck-dialog-next]")?.addEventListener("click", () => goByUser(current + 1));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight") goByUser(current + 1);
      else if (event.key === "ArrowLeft") goByUser(current - 1);
      else if (event.key === "Home") goByUser(0);
      else if (event.key === "End") goByUser(total - 1);
      else return;
      event.preventDefault();
    });
  }

  // Atajos de teclado cuando el foco está sobre el proyector.
  stage.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") goByUser(current + 1);
    else if (event.key === "ArrowLeft") goByUser(current - 1);
    else if (event.key === "Home") goByUser(0);
    else if (event.key === "End") goByUser(total - 1);
    else if (event.key === "f" || event.key === "F") openFullscreen();
    else if (event.key === "g" || event.key === "G") setView(viewMode === "grid" ? "stage" : "grid");
    else return;
    event.preventDefault();
  });

  // Deslizamiento horizontal en pantallas táctiles sin bloquear el desplazamiento vertical.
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

  // Pausa temporal si el puntero está encima, la pestaña se oculta o la sección sale de vista.
  stage.addEventListener("pointerenter", () => {
    hovering = true;
    syncPlayback();
  });
  stage.addEventListener("pointerleave", () => {
    hovering = false;
    syncPlayback();
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) offscreen = !entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0.3 },
    );
    observer.observe(stage);
  } else {
    offscreen = false;
  }

  document.addEventListener("visibilitychange", () => {
    pageHidden = document.hidden;
    syncPlayback();
  });

  if (options.reducedMotion && playButton) {
    playButton.hidden = true;
  }

  setView("stage");
  show(0, false);
}
