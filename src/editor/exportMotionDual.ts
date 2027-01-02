import { encodeAudioTrack, type EncodedAudioTrack } from "./audioEncoder";
import { prepareAudioTrackPcm, type MotionAudioInput } from "./audioTrack";
import { applyExportSpeedMultiplier } from "./documentMotion";
import {
  motionExportFileName,
  motionExportFormatMeta,
  type MotionExportPlan,
  type MotionTimelineFrame,
} from "./exportMotion";
import {
  drawScaledFrame,
  fetchMotionAudioSource,
  motionBlobToBase64,
  type MotionAudioSource,
  type MotionExportOptions,
  type MotionExportResult,
} from "./exportMotionBrowser";
import {
  canShareRenderedSlideFrames,
  planBothMotionSummary,
  slideClipFileName,
} from "./exportMotionClipsPlan";
import { buildGif, type GifFrameInput } from "./gifEncoder";
import type { TemplateDocument } from "./model";
import { collectMotionSfxEvents } from "./motionSfxSynth";
import { compositeSlideTransition } from "./motionTransitions";
import { recommendedAudioBitrate, type MotionVideoQuality } from "./motionVideoQuality";
import { surface } from "./photoRender";
import { withAnimatedScene } from "./sceneMotion";
import { openStreamingVideoEncoder, yieldFrame, type StreamingVideoEncoder } from "./videoEncoders";

/** Resultado de un clip individual producido junto al video completo en modo dual (`"both"`). */
export type DualSlideClipResult = MotionExportResult & {
  index: number;
  name: string;
};

/** Resultado completo de `renderSeriesMotionBoth`: video completo + clips individuales de una sola pasada. */
export type SeriesMotionBothResult = {
  full: MotionExportResult;
  clips: DualSlideClipResult[];
};

/** Codifica la pista de audio (archivo local, preset ambiental y/o micro-SFX) para un plan de video concreto. */
async function encodePlanAudioTrack(
  docs: readonly TemplateDocument[],
  plan: MotionExportPlan,
  format: "mp4" | "webm",
  audio: MotionAudioInput | undefined,
  videoQuality: MotionVideoQuality | undefined,
  signal?: AbortSignal,
): Promise<EncodedAudioTrack | undefined> {
  const hasEffectiveAudio = Boolean(
    audio && (audio.preset || audio.data || (audio.sfx && audio.sfx !== "none")),
  );
  if (!hasEffectiveAudio || !audio) return undefined;
  const exactDurationMs = Math.round((plan.frames.length / plan.fps) * 1000);
  const sfxEvents = audio.sfx && audio.sfx !== "none"
    ? collectMotionSfxEvents(docs, plan)
    : [];
  const pcm = await prepareAudioTrackPcm(audio, exactDurationMs, sfxEvents, signal);
  if (signal?.aborted) throw Error("Exportación cancelada.");
  return encodeAudioTrack(pcm, format, signal, recommendedAudioBitrate(videoQuality));
}

/**
 * Renderiza en una sola pasada de Konva por lámina tanto el video completo de la serie (con
 * transiciones) como todos los clips individuales (`01-<slug>..0N-<slug>`).
 *
 * Para cada lámina monta el escenario Konva una única vez y alimenta simultáneamente el codificador
 * del video completo y el codificador temporal de esa lámina, reutilizando 1:1 el mismo cuadro
 * rasterizado siempre que `canShareRenderedSlideFrames` sea verdadero. Así reduce casi a la mitad
 * el tiempo de exportación y mantiene acotado el uso de memoria (máximo 2 codificadores activos).
 */
export async function renderSeriesMotionBoth(
  docs: readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<SeriesMotionBothResult> {
  if (!docs.length) throw Error("Selecciona al menos una lámina para exportar la animación.");
  const effectiveDocs = options.speedMultiplier !== undefined
    ? docs.map((doc) => applyExportSpeedMultiplier(doc, options.speedMultiplier))
    : docs;

  const { fullPlan, perSlideSummary } = planBothMotionSummary(effectiveDocs, {
    format: options.format,
    fps: options.fps,
    maxDimension: options.maxDimension,
    transition: options.transition,
    autoAdvanceSeconds: options.autoAdvanceSeconds,
    slideOverrides: options.slideOverrides,
  });

  const meta = motionExportFormatMeta[options.format];
  const baseName = options.title ?? effectiveDocs[0].series?.name ?? effectiveDocs[0].name;
  const fullFileName = motionExportFileName(baseName, options.format);
  const fullExactDurationMs = Math.round((fullPlan.frames.length / fullPlan.fps) * 1000);

  // Agrupa los cuadros del video completo por índice de lámina para recorrer cada escenario una sola vez.
  const fullFramesBySlide = new Map<number, MotionTimelineFrame[]>();
  for (const frame of fullPlan.frames) {
    const list = fullFramesBySlide.get(frame.slideIndex);
    if (list) list.push(frame);
    else fullFramesBySlide.set(frame.slideIndex, [frame]);
  }

  const targetW = fullPlan.width;
  const targetH = fullPlan.height;
  const cleanCanvas = surface(targetW, targetH);
  const cleanCtx = cleanCanvas.getContext("2d", { willReadFrequently: true });
  const fullCanvas = surface(targetW, targetH);
  const fullCtx = fullCanvas.getContext("2d", { willReadFrequently: true });
  if (!cleanCtx || !fullCtx) {
    throw Error("No se pudo crear el lienzo 2D para capturar la animación dual.");
  }

  const hasTransitions = fullPlan.frames.some((frame) => frame.transition !== undefined);
  const prevEndCanvas = hasTransitions ? surface(targetW, targetH) : null;
  const prevEndCtx = prevEndCanvas?.getContext("2d") ?? null;
  let hasPrevSnapshot = false;

  // Abre el destino del video completo (encoder en streaming para MP4/WebM o arreglo de cuadros para GIF).
  let fullSink: StreamingVideoEncoder | null = null;
  const fullGifFrames: GifFrameInput[] = [];
  let activeClipSink: StreamingVideoEncoder | null = null;

  try {
    if (options.format !== "gif") {
      options.onProgress?.(0, fullPlan.frames.length, "Preparando audio del video completo");
      const fullAudio = await encodePlanAudioTrack(
        effectiveDocs,
        fullPlan,
        options.format,
        options.audio,
        options.videoQuality,
        options.signal,
      );
      fullSink = await openStreamingVideoEncoder({
        format: options.format,
        width: targetW,
        height: targetH,
        fps: fullPlan.fps,
        durationMs: fullExactDurationMs,
        videoQuality: options.videoQuality,
        audioTrack: fullAudio,
        signal: options.signal,
      });
    }

    const clips: DualSlideClipResult[] = [];
    for (let slideIndex = 0; slideIndex < effectiveDocs.length; slideIndex += 1) {
      if (options.signal?.aborted) throw Error("Exportación cancelada.");
      const doc = effectiveDocs[slideIndex];
      const fullBatch = fullFramesBySlide.get(slideIndex) ?? [];
      const clipPlan = perSlideSummary.clipPlans[slideIndex];
      const clipName = slideClipFileName(slideIndex, effectiveDocs.length, doc.name, options.format);
      const clipExactDurationMs = Math.round((clipPlan.frames.length / clipPlan.fps) * 1000);
      const shareFrames = canShareRenderedSlideFrames(doc, slideIndex, fullPlan, clipPlan);
      const renderScale = Math.min(targetW / doc.width, targetH / doc.height);
      const stageLabel = `Renderizando video y clip ${slideIndex + 1} de ${effectiveDocs.length}`;

      const clipGifFrames: GifFrameInput[] = [];
      let clipScratchCanvas: HTMLCanvasElement | null = null;
      let clipScratchCtx: CanvasRenderingContext2D | null = null;
      if (!shareFrames) {
        clipScratchCanvas = surface(clipPlan.width, clipPlan.height);
        clipScratchCtx = clipScratchCanvas.getContext("2d", { willReadFrequently: true });
        if (!clipScratchCtx) throw Error("No se pudo crear el lienzo auxiliar para el clip individual.");
      }

      if (options.format !== "gif") {
        const clipAudio = await encodePlanAudioTrack(
          [doc],
          clipPlan,
          options.format,
          options.audio,
          options.videoQuality,
          options.signal,
        );
        activeClipSink = await openStreamingVideoEncoder({
          format: options.format,
          width: clipPlan.width,
          height: clipPlan.height,
          fps: clipPlan.fps,
          durationMs: clipExactDurationMs,
          videoQuality: options.videoQuality,
          audioTrack: clipAudio,
          signal: options.signal,
        });
      }

      await withAnimatedScene(
        doc,
        async ({ renderAt }) => {
          for (let localIdx = 0; localIdx < fullBatch.length; localIdx += 1) {
            if (options.signal?.aborted) throw Error("Exportación cancelada.");
            const frame = fullBatch[localIdx];
            const seriesProgress = effectiveDocs.length > 1
              ? (fullPlan.frames.length > 1 ? frame.frameIndex / (fullPlan.frames.length - 1) : 1)
              : undefined;
            const rawCanvas = renderAt(frame.slideTimeMs, frame.slideDurationMs, seriesProgress);
            drawScaledFrame(rawCanvas, cleanCtx, targetW, targetH);

            // 1. Alimenta el video completo (mezclando transición contra la lámina anterior cuando corresponde).
            const fullSource = frame.transition && hasPrevSnapshot && prevEndCanvas
              ? (() => {
                compositeSlideTransition(fullCtx, prevEndCanvas, cleanCanvas, frame.transition, targetW, targetH);
                return fullCanvas;
              })()
              : cleanCanvas;
            if (fullSink) {
              await fullSink.push(fullSource, frame.timestampUs, frame.durationUs, frame.frameIndex);
            } else {
              const ctxToRead = fullSource === fullCanvas ? fullCtx : cleanCtx;
              fullGifFrames.push({
                rgba: new Uint8ClampedArray(ctxToRead.getImageData(0, 0, targetW, targetH).data),
                delayMs: frame.delayMs,
              });
            }

            // 2. Alimenta el clip individual reutilizando `cleanCanvas` cuando coincide 1:1 con el plan del clip.
            if (shareFrames) {
              const clipFrame = clipPlan.frames[localIdx];
              if (activeClipSink) {
                await activeClipSink.push(cleanCanvas, clipFrame.timestampUs, clipFrame.durationUs, localIdx);
              } else {
                clipGifFrames.push({
                  rgba: new Uint8ClampedArray(cleanCtx.getImageData(0, 0, targetW, targetH).data),
                  delayMs: clipFrame.delayMs,
                });
              }
            }

            options.onProgress?.(frame.frameIndex + 1, fullPlan.frames.length, stageLabel);
            if ((frame.frameIndex + 1) % 3 === 0) await yieldFrame();
          }

          // Caso borde (p. ej. `progressSync: "series"` o lámina de tamaño distinto): usa la misma escena ya montada.
          if (!shareFrames && clipScratchCanvas && clipScratchCtx) {
            for (let localIdx = 0; localIdx < clipPlan.frames.length; localIdx += 1) {
              if (options.signal?.aborted) throw Error("Exportación cancelada.");
              const clipFrame = clipPlan.frames[localIdx];
              const rawClip = renderAt(clipFrame.slideTimeMs, clipFrame.slideDurationMs, undefined);
              drawScaledFrame(rawClip, clipScratchCtx, clipPlan.width, clipPlan.height);
              if (activeClipSink) {
                await activeClipSink.push(clipScratchCanvas, clipFrame.timestampUs, clipFrame.durationUs, localIdx);
              } else {
                clipGifFrames.push({
                  rgba: new Uint8ClampedArray(clipScratchCtx.getImageData(0, 0, clipPlan.width, clipPlan.height).data),
                  delayMs: clipFrame.delayMs,
                });
              }
              if ((localIdx + 1) % 3 === 0) await yieldFrame();
            }
          }

          // Conserva el cuadro limpio final de esta lámina para la transición de entrada de la siguiente.
          if (hasTransitions && slideIndex < effectiveDocs.length - 1 && prevEndCtx) {
            prevEndCtx.globalAlpha = 1;
            prevEndCtx.drawImage(cleanCanvas, 0, 0, targetW, targetH);
            hasPrevSnapshot = true;
          }
        },
        {
          scale: renderScale,
          initialTimeMs: fullBatch[0]?.slideTimeMs,
          initialDurationMs: fullBatch[0]?.slideDurationMs,
          initialSeriesProgress: effectiveDocs.length > 1 && fullBatch[0]
            ? (fullPlan.frames.length > 1 ? fullBatch[0].frameIndex / (fullPlan.frames.length - 1) : 1)
            : undefined,
        },
      );

      // Cierra y empaqueta el clip de esta lámina de inmediato para liberar su codificador antes de la siguiente.
      let clipBytes: Uint8Array;
      let clipCodec: MotionExportResult["codec"];
      if (activeClipSink) {
        const encoded = await activeClipSink.finish();
        activeClipSink = null;
        clipBytes = encoded.bytes;
        clipCodec = encoded.codec;
      } else {
        clipBytes = buildGif(clipGifFrames, { width: clipPlan.width, height: clipPlan.height, loopCount: 0 });
      }
      clips.push({
        index: slideIndex + 1,
        name: doc.name,
        blob: new Blob([new Uint8Array(clipBytes)], { type: meta.mime }),
        format: options.format,
        fileName: clipName,
        width: clipPlan.width,
        height: clipPlan.height,
        fps: clipPlan.fps,
        frameCount: clipPlan.frames.length,
        durationMs: clipPlan.totalDurationMs,
        ...(clipCodec ? { codec: clipCodec } : {}),
      });
    }

    if (options.signal?.aborted) throw Error("Exportación cancelada.");
    options.onProgress?.(fullPlan.frames.length, fullPlan.frames.length, `Empaquetando ${meta.label} completo`);
    await yieldFrame();

    let fullBytes: Uint8Array;
    let fullCodec: MotionExportResult["codec"];
    if (fullSink) {
      const encoded = await fullSink.finish();
      fullSink = null;
      fullBytes = encoded.bytes;
      fullCodec = encoded.codec;
    } else {
      fullBytes = buildGif(fullGifFrames, { width: targetW, height: targetH, loopCount: 0 });
    }

    return {
      full: {
        blob: new Blob([new Uint8Array(fullBytes)], { type: meta.mime }),
        format: options.format,
        fileName: fullFileName,
        width: targetW,
        height: targetH,
        fps: fullPlan.fps,
        frameCount: fullPlan.frames.length,
        durationMs: fullPlan.totalDurationMs,
        ...(fullCodec ? { codec: fullCodec } : {}),
      },
      clips,
    };
  } catch (error) {
    activeClipSink?.abort();
    fullSink?.abort();
    throw error;
  }
}

/**
 * Variante serializable a base64 de `renderSeriesMotionBoth` para transportar video completo + clips
 * individuales desde Chromium hacia CLI y MCP en una sola invocación.
 */
export async function renderSeriesMotionBothBase64(
  docs: readonly TemplateDocument[],
  options: Pick<MotionExportOptions, "format" | "title" | "fps" | "maxDimension" | "videoQuality" | "transition" | "autoAdvanceSeconds" | "speedMultiplier"> & {
    audioSource?: MotionAudioSource;
  },
) {
  const { audioSource, ...restOptions } = options;
  const audio = await fetchMotionAudioSource(audioSource);
  const { full, clips } = await renderSeriesMotionBoth(docs, { ...restOptions, ...(audio ? { audio } : {}) });
  const motionBase64 = await motionBlobToBase64(full.blob);
  const serializedClips = await Promise.all(clips.map(async (clip) => ({
    index: clip.index,
    name: clip.name,
    fileName: clip.fileName,
    base64: await motionBlobToBase64(clip.blob),
    durationMs: clip.durationMs,
    frameCount: clip.frameCount,
    width: clip.width,
    height: clip.height,
  })));
  return {
    motionFileName: full.fileName,
    motionBase64,
    motionExtension: full.format,
    motionDurationMs: full.durationMs,
    motionFrameCount: full.frameCount,
    motionWidth: full.width,
    motionHeight: full.height,
    clips: serializedClips,
  };
}
