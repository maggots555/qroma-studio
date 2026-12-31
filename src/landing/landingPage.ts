import { bindInstallAppButton, registerPwaServiceWorker } from "../editor/pwa";
import { initHeroMesh } from "./heroMesh";

/** Preferencias de movimiento y precisión del puntero detectadas en el dispositivo. */
interface LandingDevicePrefs {
  /** `true` si el usuario pidió reducir animaciones y transiciones. */
  reducedMotion: boolean;
  /** `true` si el dispositivo cuenta con ratón o trackpad preciso. */
  finePointer: boolean;
}

/**
 * Activa los controles de guías y la inclinación 3D sutil sobre la captura del editor en el hero.
 *
 * @param prefs Preferencias de movimiento y puntero del navegador.
 */
function initHeroStage(prefs: LandingDevicePrefs): void {
  const stage = document.querySelector<HTMLElement>("[data-landing-stage]");
  const coords = document.querySelector<HTMLElement>("[data-landing-coords]");
  const toggles = document.querySelectorAll<HTMLButtonElement>(".landing-toggle");

  // Conmutadores de guías sobre la captura (márgenes de seguridad, guías magnéticas y aviso IA).
  for (const button of toggles) {
    button.addEventListener("click", () => {
      const layer = button.dataset.layer;
      if (!stage || !layer) return;
      const next = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(next));
      stage.dataset[layer] = next ? "on" : "off";
    });
  }

  if (!stage || !prefs.finePointer || prefs.reducedMotion) return;

  // Inclinación contenida (máx. ±3° en Y y ±2.25° en X) y coordenadas simuladas en píxeles de 1080×1080.
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const rect = stage.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    const tiltY = (nx - 0.5) * 6;
    const tiltX = (0.5 - ny) * 4.5;
    stage.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
    stage.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
    if (coords) {
      const pxX = Math.max(0, Math.min(1080, Math.round(nx * 1080)));
      const pxY = Math.max(0, Math.min(1080, Math.round(ny * 1080)));
      coords.textContent = `X ${pxX} px · Y ${pxY} px`;
    }
  });

  stage.addEventListener("pointerleave", () => {
    stage.style.setProperty("--tilt-x", "0deg");
    stage.style.setProperty("--tilt-y", "0deg");
    if (coords) coords.textContent = "Lienzo 1080 × 1080 px";
  });
}

/**
 * Conecta las pestañas de «Cómo funciona» con soporte de clic y flechas izquierda/derecha.
 */
function initWorkModeTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".landing-tab"));
  if (tabs.length === 0) return;

  /** Activa la pestaña elegida y oculta los demás paneles asociados. */
  function selectTab(target: HTMLButtonElement): void {
    for (const tab of tabs) {
      const active = tab === target;
      tab.setAttribute("aria-selected", String(active));
      const panelId = tab.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) panel.hidden = !active;
    }
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const nextIndex = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      const nextTab = tabs[nextIndex];
      selectTab(nextTab);
      nextTab.focus();
    });
  }
}

/**
 * Revela suavemente cada bloque `[data-reveal]` una sola vez al entrar en el viewport.
 *
 * @param reducedMotion Si es `true`, omite la animación y deja todo visible desde el inicio.
 */
function initScrollReveal(reducedMotion: boolean): void {
  const revealNodes = document.querySelectorAll<HTMLElement>("[data-reveal]");
  if (reducedMotion || !("IntersectionObserver" in window) || revealNodes.length === 0) return;

  document.documentElement.classList.add("has-reveal");
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-reveal", "visible");
        observer.unobserve(entry.target);
      }
    },
    // Umbral bajo (0.04) para que secciones altas como el Bento Grid se revelen apenas asoman en móvil y escritorio.
    { threshold: 0.04, rootMargin: "0px 0px -20px 0px" },
  );
  for (const node of revealNodes) observer.observe(node);
}

/**
 * Marca con `aria-current="location"` el enlace de navegación correspondiente a la sección visible.
 * Funciona tanto con la barra de escritorio como con la fila deslizable en móvil.
 *
 * @param reducedMotion Si es `true`, desplaza la barra móvil sin animación suave.
 */
function initSectionSpy(reducedMotion: boolean): void {
  const nav = document.querySelector<HTMLElement>(".landing-nav");
  if (!nav || !("IntersectionObserver" in window)) return;

  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
  if (links.length === 0) return;

  // Agrupa enlaces por id de sección para sincronizar escritorio y móvil en una sola pasada.
  const linksById = new Map<string, HTMLAnchorElement[]>();
  const orderedIds: string[] = [];
  for (const link of links) {
    const id = link.getAttribute("href")?.slice(1) ?? "";
    if (!id || !document.getElementById(id)) continue;
    const list = linksById.get(id);
    if (list) list.push(link);
    else {
      linksById.set(id, [link]);
      orderedIds.push(id);
    }
  }
  if (orderedIds.length === 0) return;

  let activeId = "";
  const visibleIds = new Set<string>();

  /** Aplica `aria-current="location"` solo a los enlaces de la sección activa. */
  function setActive(nextId: string): void {
    if (nextId === activeId) return;
    activeId = nextId;
    for (const [id, group] of linksById) {
      const isCurrent = id === activeId;
      for (const link of group) {
        if (isCurrent) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
    // En móvil (barra horizontal deslizable), centra el enlace activo sin mover el scroll vertical.
    const navList = nav?.querySelector<HTMLElement>(".landing-links");
    const activeLink = activeId ? linksById.get(activeId)?.[0] : undefined;
    if (navList && activeLink && navList.scrollWidth > navList.clientWidth) {
      const targetLeft = activeLink.offsetLeft - (navList.clientWidth - activeLink.offsetWidth) / 2;
      navList.scrollTo({ left: Math.max(0, targetLeft), behavior: reducedMotion ? "auto" : "smooth" });
    }
  }

  for (const [id, group] of linksById) {
    for (const link of group) {
      link.addEventListener("click", () => setActive(id));
    }
  }

  /** Resuelve la sección activa; al llegar al fondo de la página fuerza la última sección (#privacidad). */
  function syncActive(): void {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const atBottom = maxScroll > 0 && window.scrollY >= maxScroll - 4;
    if (atBottom) {
      setActive(orderedIds[orderedIds.length - 1]);
      return;
    }
    const next = orderedIds.find((id) => visibleIds.has(id)) ?? "";
    setActive(next);
  }

  // Franja activa en el tercio superior del viewport (debajo de la cabecera fija).
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visibleIds.add(entry.target.id);
        else visibleIds.delete(entry.target.id);
      }
      syncActive();
    },
    { rootMargin: "-22% 0px -60% 0px", threshold: 0 },
  );

  // Detecta la llegada al final de la página (en pantallas altas la última sección no sube al tercio superior).
  let bottomFrame = 0;
  function scheduleBottomSync(): void {
    if (bottomFrame) return;
    bottomFrame = window.requestAnimationFrame(() => {
      bottomFrame = 0;
      syncActive();
    });
  }
  window.addEventListener("scroll", scheduleBottomSync, { passive: true });
  window.addEventListener("resize", scheduleBottomSync, { passive: true });

  for (const id of orderedIds) {
    const section = document.getElementById(id);
    if (section) observer.observe(section);
  }
}

/**
 * Actualiza la barra continua de progreso de lectura en el borde inferior de la cabecera.
 * Agrupa lecturas en `requestAnimationFrame` con listeners pasivos para mantener 60 fps.
 */
function initScrollProgress(): void {
  const bar = document.querySelector<HTMLElement>("[data-landing-progress]");
  if (!bar) return;

  let frame = 0;

  /** Calcula la fracción recorrida de la página (0 a 1) y la escribe en `--scroll-progress`. */
  function update(): void {
    frame = 0;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
    bar?.style.setProperty("--scroll-progress", ratio.toFixed(4));
  }

  /** Programa una única actualización por cuadro de pantalla. */
  function schedule(): void {
    if (frame) return;
    frame = window.requestAnimationFrame(update);
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  update();
}

/**
 * Arranca la interactividad general de la portada sin cargar React ni Konva:
 * registro PWA, malla del hero, controles del escenario, pestañas, revelado, progreso y scrollspy.
 */
export function initLandingPage(): void {
  registerPwaServiceWorker();
  bindInstallAppButton(document.querySelector<HTMLButtonElement>("[data-landing-install]"));

  const prefs: LandingDevicePrefs = {
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    finePointer: window.matchMedia("(hover: hover) and (pointer: fine)").matches,
  };

  // Malla interactiva de puntos (ola + cascada) y spotlight difuso en el hero.
  const hero = document.querySelector<HTMLElement>("[data-landing-hero]");
  const meshCanvas = document.querySelector<HTMLCanvasElement>("[data-landing-mesh]");
  const spotlight = document.querySelector<HTMLElement>("[data-landing-spotlight]");
  if (hero && meshCanvas) {
    initHeroMesh(hero, meshCanvas, spotlight, prefs);
  }

  initHeroStage(prefs);
  initWorkModeTabs();
  initScrollReveal(prefs.reducedMotion);
  initScrollProgress();
  initSectionSpy(prefs.reducedMotion);
}
