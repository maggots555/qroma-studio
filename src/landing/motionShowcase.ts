/**
 * Control interactivo del reproductor con capítulos de «Qroma en movimiento».
 *
 * Sincroniza un `<video>` HTML5 sin React ni librerías externas: actualiza la ficha lateral,
 * los 9 segmentos proporcionales de progreso, las miniaturas y el brillo ambiental según el
 * segundo actual del video. También pausa automáticamente si el usuario sale de la sección
 * o cambia de pestaña para no dejar audio sonando fuera de pantalla.
 */

/** Rango temporal de un capítulo extraído de los atributos `data-start` y `data-end` del DOM. */
interface ChapterRange {
  /** Segundo exacto en que empieza la escena. */
  start: number;
  /** Segundo en que termina la escena. */
  end: number;
}

/** Extiende `HTMLVideoElement` con el método propietario de pantalla completa en iOS Safari. */
interface SafariVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
}

/**
 * Convierte segundos a formato `m:ss` (por ejemplo `67.6` → `"1:07"`).
 *
 * @param seconds Tiempo en segundos.
 * @returns Texto formateado de minutos y segundos con dos dígitos.
 */
function formatClock(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Calcula qué índice de capítulo corresponde a un segundo dado del video.
 *
 * @param ranges Lista ordenada de rangos temporales de los capítulos.
 * @param time Tiempo actual del video en segundos.
 * @returns Índice del capítulo activo (entre `0` y `ranges.length - 1`).
 */
function findChapterIndex(ranges: ChapterRange[], time: number): number {
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    // Un margen mínimo de 0.08 s evita parpadeos al saltar exactamente al inicio de un capítulo.
    if (time + 0.08 >= ranges[i].start) return i;
  }
  return 0;
}

/**
 * Conecta controles de reproducción, capítulos clicables, atajos de teclado y pausa al salir de vista.
 *
 * @param root Sección `[data-motion]` con el video, segmentos, fichas y miniaturas ya renderizados.
 */
export function initMotionShowcase(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>("[data-motion-stage]");
  const video = root.querySelector<SafariVideoElement>("[data-motion-video]");
  const playHero = root.querySelector<HTMLButtonElement>("[data-motion-play-hero]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-motion-play]");
  const muteBtn = root.querySelector<HTMLButtonElement>("[data-motion-mute]");
  const fullscreenBtn = root.querySelector<HTMLButtonElement>("[data-motion-fullscreen]");
  const timeLabel = root.querySelector<HTMLElement>("[data-motion-time]");
  const info = root.querySelector<HTMLElement>("[data-motion-info]");
  const segments = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-motion-seg]"));
  const details = Array.from(root.querySelectorAll<HTMLElement>("[data-motion-detail]"));
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-motion-thumb]"));

  if (!stage || !video || segments.length === 0) return;

  const ranges: ChapterRange[] = segments.map((seg) => ({
    start: Number(seg.dataset.start ?? "0"),
    end: Number(seg.dataset.end ?? "10"),
  }));
  const fallbackDuration = ranges[ranges.length - 1]?.end || 105;

  let activeChapter = 0;

  /**
   * Actualiza la ficha lateral, miniaturas y brillo ambiental para el capítulo elegido.
   *
   * @param index Índice de capítulo a mostrar (`0`..`total - 1`).
   * @param announce `true` cuando el cambio fue pedido por la persona para anunciarlo en lectores de pantalla.
   */
  function syncChapter(index: number, announce: boolean): void {
    activeChapter = index;
    details.forEach((detail, i) => {
      detail.hidden = i !== index;
    });
    thumbs.forEach((thumb, i) => {
      thumb.setAttribute("aria-current", String(i === index));
    });
    const detail = details[index];
    if (detail?.dataset.glowA) root.style.setProperty("--motion-a", detail.dataset.glowA);
    if (detail?.dataset.glowB) root.style.setProperty("--motion-b", detail.dataset.glowB);
    info?.setAttribute("aria-live", announce ? "polite" : "off");
  }

  /**
   * Sincroniza el reloj y el llenado de los 9 segmentos con `video.currentTime`.
   *
   * @param time Tiempo actual en segundos.
   */
  function syncProgress(time: number): void {
    const duration = Number.isFinite(video?.duration) && (video?.duration ?? 0) > 0
      ? (video?.duration ?? fallbackDuration)
      : fallbackDuration;

    if (timeLabel) {
      timeLabel.textContent = `${formatClock(time)} / ${formatClock(duration)}`;
    }

    const nextIndex = findChapterIndex(ranges, time);
    if (nextIndex !== activeChapter) {
      syncChapter(nextIndex, false);
    }

    // Cada segmento muestra 1 si ya pasó, 0 si falta y la fracción exacta en el capítulo activo.
    segments.forEach((seg, i) => {
      const range = ranges[i];
      if (i < activeChapter) {
        seg.dataset.state = "done";
        seg.style.setProperty("--seg-fill", "1");
      } else if (i === activeChapter) {
        seg.dataset.state = "active";
        const span = Math.max(0.1, range.end - range.start);
        const ratio = Math.min(1, Math.max(0, (time - range.start) / span));
        seg.style.setProperty("--seg-fill", ratio.toFixed(4));
      } else {
        seg.dataset.state = "next";
        seg.style.setProperty("--seg-fill", "0");
      }
    });
  }

  /** Refleja en atributos `data-*` y `aria-*` si el video está reproduciendo o silenciado. */
  function syncPlayState(): void {
    const playing = !video!.paused && !video!.ended;
    root.dataset.playing = String(playing);
    if (playing) root.dataset.started = "true";
    if (playBtn) {
      playBtn.setAttribute("aria-pressed", String(playing));
      playBtn.setAttribute("aria-label", playing ? "Pausar video" : "Reproducir video");
    }
    const muted = video!.muted || video!.volume === 0;
    root.dataset.muted = String(muted);
    if (muteBtn) {
      muteBtn.setAttribute("aria-pressed", String(muted));
      muteBtn.setAttribute("aria-label", muted ? "Activar audio" : "Silenciar audio");
    }
  }

  /** Alterna entre reproducir y pausar el video; si llegó al final, reinicia desde 0:00. */
  function togglePlay(): void {
    if (video!.ended) video!.currentTime = 0;
    if (video!.paused) {
      root.dataset.started = "true";
      void video!.play().catch(() => {
        // Si el navegador bloquea la reproducción (por ejemplo política de audio), se refleja el estado real.
        syncPlayState();
      });
    } else {
      video!.pause();
    }
  }

  /**
   * Salta directamente al inicio de un capítulo y comienza a reproducirlo.
   *
   * @param index Índice de capítulo destino (se envuelve en módulo si sale de rango).
   */
  function jumpToChapter(index: number): void {
    const total = ranges.length;
    const target = ((index % total) + total) % total;
    const targetSec = ranges[target].start;
    root.dataset.started = "true";
    syncChapter(target, true);

    /** Aplica el salto de tiempo una vez que los metadatos del MP4 están listos. */
    const seekAndPlay = (): void => {
      video!.currentTime = targetSec;
      syncProgress(targetSec);
      void video!.play().catch(() => syncPlayState());
    };

    // Con preload="none", el primer clic en un capítulo dispara la carga de metadatos antes de posicionar.
    if (video!.readyState >= 1) {
      seekAndPlay();
    } else {
      video!.addEventListener("loadedmetadata", seekAndPlay, { once: true });
      video!.load();
    }
  }

  /** Abre o cierra pantalla completa del escenario, con respaldo nativo para iOS Safari. */
  function toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    if (typeof stage!.requestFullscreen === "function") {
      void stage!.requestFullscreen();
    } else if (typeof video!.webkitEnterFullscreen === "function") {
      video!.webkitEnterFullscreen();
    }
  }

  // Interacción principal del escenario y barra de controles.
  playHero?.addEventListener("click", (event) => {
    event.stopPropagation();
    togglePlay();
  });
  stage.addEventListener("click", () => togglePlay());
  playBtn?.addEventListener("click", () => togglePlay());
  muteBtn?.addEventListener("click", () => {
    video.muted = !video.muted;
    syncPlayState();
  });
  fullscreenBtn?.addEventListener("click", () => toggleFullscreen());

  // Clic en segmentos de la barra y en la tira de miniaturas inferiores.
  segments.forEach((seg, i) => seg.addEventListener("click", () => jumpToChapter(i)));
  thumbs.forEach((thumb, i) => thumb.addEventListener("click", () => jumpToChapter(i)));

  // Atajos de teclado cuando el foco está en el escenario del video.
  stage.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "k" || event.key === "K") {
      togglePlay();
    } else if (event.key === "ArrowRight") {
      jumpToChapter(activeChapter + 1);
    } else if (event.key === "ArrowLeft") {
      jumpToChapter(activeChapter - 1);
    } else if (event.key === "m" || event.key === "M") {
      video.muted = !video.muted;
      syncPlayState();
    } else if (event.key === "f" || event.key === "F") {
      toggleFullscreen();
    } else {
      return;
    }
    event.preventDefault();
  });

  // Eventos nativos del elemento <video>.
  video.addEventListener("play", syncPlayState);
  video.addEventListener("pause", syncPlayState);
  video.addEventListener("volumechange", syncPlayState);
  video.addEventListener("loadedmetadata", () => syncProgress(video.currentTime));
  video.addEventListener("timeupdate", () => syncProgress(video.currentTime));
  video.addEventListener("ended", () => {
    syncPlayState();
    syncProgress(video.duration || fallbackDuration);
  });

  // Pausa si la sección sale por completo de pantalla o la persona cambia de pestaña.
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting && !video.paused) video.pause();
        }
      },
      { threshold: 0.08 },
    );
    observer.observe(stage);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !video.paused) video.pause();
  });

  syncPlayState();
  syncProgress(0);
}
