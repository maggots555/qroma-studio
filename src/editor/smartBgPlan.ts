import { formatMegabytes, type SmartBgQuality } from "./smartBgProfile";
import type { SmartBgCacheStatus, SmartBgProgress, SmartBgResult } from "./smartBgEngine";

/** Entradas mínimas del diálogo Retocar para decidir el estado del botón «Quitar fondo (IA)». */
export type SmartBgActionInput = {
  /** true cuando la foto original y su máscara ya terminaron de cargarse en el diálogo. */
  hasImage: boolean;
  /** true cuando el diálogo está guardando la máscara final (`Aplicar retoque`). */
  applying: boolean;
  /** true mientras el motor ONNX descarga el modelo o recorta la fotografía. */
  running: boolean;
  /** true cuando la persona tiene activada la vista «Ver original». */
  comparing: boolean;
  /** Estado consultado en caché para la calidad actualmente elegida (o null si aún se consulta). */
  cacheStatus: SmartBgCacheStatus | null;
  /** Último avance recibido del motor mientras `running` es true. */
  progress: SmartBgProgress | null;
  /** Precisión elegida por la persona (`auto`, `fast` o `high`). */
  quality: SmartBgQuality;
};

/** Estado derivado que pinta la interfaz del diálogo Retocar sin duplicar reglas en JSX. */
export type SmartBgActionPlan = {
  /** true cuando la persona puede iniciar el recorte inteligente. */
  canRun: boolean;
  /** true cuando se muestra el botón Cancelar para interrumpir descarga o inferencia. */
  canCancel: boolean;
  /** true cuando el selector de precisión debe quedar bloqueado. */
  disableQuality: boolean;
  /** Etiqueta del botón principal de recorte inteligente. */
  buttonLabel: string;
  /** Texto descriptivo de la fase actual mientras se ejecuta (cadena vacía en reposo). */
  statusText: string;
  /** Porcentaje de barra de progreso (0..100) o null cuando la fase es indeterminada. */
  progressPercent: number | null;
  /** Nota breve que informa si el modelo ya vive en caché o su tamaño de primera descarga. */
  cacheHint: string;
};

/**
 * Calcula qué controles de «Quitar fondo (IA)» se habilitan y qué textos de progreso o caché
 * debe mostrar el diálogo Retocar en cada instante.
 */
export function planSmartBgAction(input: SmartBgActionInput): SmartBgActionPlan {
  const { hasImage, applying, running, comparing, cacheStatus, progress, quality } = input;
  const canRun = hasImage && !applying && !running && !comparing;
  const canCancel = running && !applying;
  const disableQuality = !hasImage || applying || running;

  let statusText = "";
  let progressPercent: number | null = null;

  if (running) {
    if (!progress || progress.phase === "checking") {
      statusText = "Preparando modelo local…";
    } else if (progress.phase === "downloading") {
      const sizeText = progress.totalBytes ? ` (${formatMegabytes(progress.totalBytes)})` : "";
      const pct = progress.percent ?? 0;
      statusText = `Descargando modelo local${sizeText}… ${pct} %`;
      progressPercent = pct;
    } else if (progress.phase === "loading-cache") {
      statusText = "Cargando modelo desde caché local…";
      progressPercent = progress.percent ?? 100;
    } else if (progress.phase === "initializing") {
      statusText = "Iniciando motor local…";
    } else {
      const engine = progress.provider === "webgpu" ? "WebGPU" : "WebAssembly";
      statusText = `Recortando fondo en tu equipo (${engine})…`;
    }
  }

  let cacheHint = "";
  if (cacheStatus) {
    const profileLabel = cacheStatus.profileId === "high" ? "Alta precisión" : "Compacto";
    const noGpuNote = cacheStatus.downgradedWithoutWebGpu ? " (sin WebGPU: usa compacto)" : "";
    if (cacheStatus.cached) {
      cacheHint = `${profileLabel} guardado en este navegador${noGpuNote}.`;
    } else {
      const size = formatMegabytes(cacheStatus.approxBytes);
      const autoSuffix = quality === "auto"
        ? (cacheStatus.isMobile ? " · ajustado para móvil" : " · automático")
        : "";
      cacheHint = `Primera vez: descarga ${size} (${profileLabel}${autoSuffix}${noGpuNote}) y queda guardado en caché.`;
    }
  }

  return {
    canRun,
    canCancel,
    disableQuality,
    buttonLabel: running ? "Recortando…" : "Quitar fondo (IA)",
    statusText,
    progressPercent,
    cacheHint,
  };
}

/**
 * Redacta un resumen breve en español tras terminar un recorte inteligente, advirtiendo si
 * la silueta resultó casi vacía o completa para que la persona use deshacer o los pinceles.
 */
export function describeSmartBgResult(result: SmartBgResult): { message: string; isWarning: boolean } {
  const seconds = (result.durationMs / 1000).toFixed(result.durationMs < 10_000 ? 1 : 0);
  const engine = result.provider === "webgpu" ? "WebGPU" : "WASM";
  const source = result.fromCache ? "caché local" : "descargado y guardado";

  if (result.quality.isEmpty) {
    return {
      isWarning: true,
      message: `La IA casi no detectó sujeto (${seconds} s · ${engine}). Usa Deshacer (Ctrl+Z) o el pincel Recuperar.`,
    };
  }
  if (result.quality.isFull) {
    return {
      isWarning: true,
      message: `La IA conservó casi toda la imagen (${seconds} s · ${engine}). Prueba Alta precisión o ajusta con Borrar.`,
    };
  }
  return {
    isWarning: false,
    message: `Fondo recortado en ${seconds} s (${engine} · ${source}). Puedes pulir bordes con el pincel o deshacer.`,
  };
}
