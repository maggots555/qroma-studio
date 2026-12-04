import { publicUrl } from "./publicUrl";

/**
 * Evento no estándar disparado por navegadores basados en Chromium cuando la app
 * cumple los requisitos de PWA instalable.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

/**
 * Registra el Service Worker estático tras cargar la página para habilitar uso offline
 * e instalación PWA sin interferir con el arranque visual de la portada ni del editor.
 */
export function registerPwaServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const register = () => {
    void navigator.serviceWorker
      .register(publicUrl("/sw.js"), { scope: publicUrl("/") })
      .catch(() => {
        // En contextos sin soporte (por ejemplo navegación privada estricta) la app sigue normal.
      });
  };

  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}

/**
 * Conecta un botón discreto «Instalar app» al evento beforeinstallprompt del navegador.
 * El botón permanece oculto por defecto y solo aparece si el navegador permite instalación directa
 * y la app no se está ejecutando ya en modo standalone.
 *
 * @param button Elemento <button> que dispara el cuadro nativo de instalación.
 */
export function bindInstallAppButton(button: HTMLButtonElement | null): void {
  if (!button || typeof window === "undefined") return;

  // Si ya está abierta como aplicación instalada, no tiene sentido mostrar el botón de instalación.
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return;

  let deferredPrompt: BeforeInstallPromptEvent | null = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    button.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    button.hidden = true;
  });

  button.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    button.disabled = true;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        button.hidden = true;
      }
    } finally {
      button.disabled = false;
    }
  });
}
