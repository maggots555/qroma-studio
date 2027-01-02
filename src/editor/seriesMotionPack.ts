import { openAgentArchive } from "./agentArchive";
import {
  orderDeckSourceEntries,
  resolveDeckOutputTitle,
  type DeckOrderMode,
  type DeckSourceMeta,
  type PptxTransition,
} from "./deckSourcePlan";
import { seriesDeckBaseName } from "./exportDeck";
import type { MotionExportFormat } from "./exportMotion";
import {
  resolveSeriesMotionDelivery,
  slideClipFileName,
  type SeriesMotionDeliveryMode,
} from "./exportMotionClipsPlan";
import { renderSeriesMotionBase64, type MotionAudioSource } from "./exportMotionBrowser";
import { renderSeriesMotionBothBase64 } from "./exportMotionDual";
import type { TemplateDocument } from "./model";
import type { MotionVideoQuality } from "./motionVideoQuality";
import { assets } from "./storage";

/** Entrada de archivo `.qroma` servido en memoria a Chromium para componer un video/GIF de serie. */
export type ArchiveMotionSource = {
  inputIndex: number;
  url: string;
  fileName: string;
  file: string;
};

/**
 * Abre una lista de archivos `.qroma` en Chromium, los ordena con las mismas reglas que
 * `qroma_presentar` (`auto`, `serie`, `archivo`, `explicito`), renderiza la serie animada
 * con transiciones usando exactamente `renderSeriesMotionBase64` del navegador y limpia
 * todos los recursos temporales de IndexedDB al terminar.
 */
export async function renderArchiveSeriesMotion(
  sources: readonly ArchiveMotionSource[],
  options: {
    format: MotionExportFormat;
    title?: string;
    fallbackFolder?: string;
    order?: DeckOrderMode;
    preferExplicit?: boolean;
    fps?: number;
    maxDimension?: number;
    videoQuality?: MotionVideoQuality;
    transition?: PptxTransition;
    autoAdvanceSeconds?: number;
    speedMultiplier?: number;
    audioSource?: MotionAudioSource;
    perSlide?: boolean | SeriesMotionDeliveryMode | "ambos";
    selectedSlides?: readonly number[];
    totalSlides?: number;
  },
) {
  if (!sources.length) {
    throw Error("Indica al menos un archivo .qroma para exportar la animación.");
  }
  const embeddedIds = new Set<string>();
  try {
    const entries: Array<DeckSourceMeta & { doc: TemplateDocument; file: string }> = [];
    for (const source of sources) {
      const opened = await openAgentArchive(source.url, true);
      for (const id of opened.embeddedIds) embeddedIds.add(id);
      const doc = opened.doc;
      entries.push({
        inputIndex: source.inputIndex,
        fileName: source.fileName,
        file: source.file,
        name: doc.name,
        width: doc.width,
        height: doc.height,
        createdAt: doc.createdAt,
        series: doc.series,
        doc,
      });
    }

    const { ordered, orderBy } = orderDeckSourceEntries(
      entries,
      options.order ?? "auto",
      Boolean(options.preferExplicit),
    );
    const finalTitle = resolveDeckOutputTitle(options.title, ordered, options.fallbackFolder);
    const baseName = seriesDeckBaseName(finalTitle, options.selectedSlides, options.totalSlides);
    const delivery = resolveSeriesMotionDelivery(options.perSlide);
    if (delivery === "both") {
      // Una sola pasada Konva por lámina: entrega video completo con transiciones + todos los clips individuales.
      const dual = await renderSeriesMotionBothBase64(
        ordered.map((entry) => entry.doc),
        {
          format: options.format,
          title: baseName,
          fps: options.fps,
          maxDimension: options.maxDimension,
          videoQuality: options.videoQuality,
          transition: options.transition,
          autoAdvanceSeconds: options.autoAdvanceSeconds,
          speedMultiplier: options.speedMultiplier,
          audioSource: options.audioSource,
        },
      );
      return {
        title: finalTitle,
        orderBy,
        perSlide: "ambos" as const,
        slides: ordered.map((entry, idx) => ({
          index: idx + 1,
          name: entry.name,
          width: entry.width,
          height: entry.height,
          file: entry.file,
          ...(entry.series ? { series: entry.series } : {}),
        })),
        ...dual,
        clips: dual.clips.map((clip, idx) => ({ ...clip, file: ordered[idx]?.file ?? "" })),
      };
    }
    if (delivery === "perSlide") {
      // Renderiza cada lámina por separado en la misma sesión de Chromium para carruseles deslizables.
      const clips = [];
      for (let i = 0; i < ordered.length; i += 1) {
        const entry = ordered[i];
        const fileName = slideClipFileName(i, ordered.length, entry.name, options.format);
        const clip = await renderSeriesMotionBase64([entry.doc], {
          format: options.format,
          title: fileName.replace(/\.[^.]+$/, ""),
          fps: options.fps,
          maxDimension: options.maxDimension,
          videoQuality: options.videoQuality,
          transition: "none",
          autoAdvanceSeconds: options.autoAdvanceSeconds,
          speedMultiplier: options.speedMultiplier,
          audioSource: options.audioSource,
          allowStaticSingle: ordered.length > 1,
        });
        clips.push({
          index: i + 1,
          name: entry.name,
          file: entry.file,
          fileName,
          base64: clip.motionBase64,
          durationMs: clip.motionDurationMs,
          frameCount: clip.motionFrameCount,
          width: clip.motionWidth,
          height: clip.motionHeight,
        });
      }
      return {
        title: finalTitle,
        orderBy,
        perSlide: true as const,
        slides: ordered.map((entry, idx) => ({
          index: idx + 1,
          name: entry.name,
          width: entry.width,
          height: entry.height,
          file: entry.file,
          ...(entry.series ? { series: entry.series } : {}),
        })),
        clips,
      };
    }

    const motion = await renderSeriesMotionBase64(
      ordered.map((entry) => entry.doc),
      {
        format: options.format,
        title: baseName,
        fps: options.fps,
        maxDimension: options.maxDimension,
        videoQuality: options.videoQuality,
        transition: options.transition,
        autoAdvanceSeconds: options.autoAdvanceSeconds,
        speedMultiplier: options.speedMultiplier,
        audioSource: options.audioSource,
      },
    );

    return {
      title: finalTitle,
      orderBy,
      slides: ordered.map((entry, idx) => ({
        index: idx + 1,
        name: entry.name,
        width: entry.width,
        height: entry.height,
        file: entry.file,
        ...(entry.series ? { series: entry.series } : {}),
      })),
      ...motion,
    };
  } finally {
    // Libera los blobs temporales cargados desde los .qroma en el IndexedDB aislado de esta sesión.
    for (const id of embeddedIds) {
      await assets.remove?.(id).catch(() => {});
    }
  }
}
