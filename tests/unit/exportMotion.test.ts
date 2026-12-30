import assert from "node:assert/strict";
import { test } from "node:test";
import {
  maxFramesForMotionFormat,
  motionExportFileName,
  planMotionExportDimensions,
  planMotionExportTimeline,
  recommendedWebmBitrate,
} from "../../src/editor/exportMotion";
import { buildGif } from "../../src/editor/gifEncoder";
import { encodePcmToAacWasm, parseAdtsFrames } from "../../src/editor/aacWasmEncoder";
import { applyAudioEnvelope, resolveAudioEnvelopePlan } from "../../src/editor/audioTrack";
import { buildAacAudioSpecificConfig, buildOpusDopsBox } from "../../src/editor/mp4AudioTrack";
import { buildAvcDecoderConfig, buildMp4, splitAnnexBNalus } from "../../src/editor/mp4Muxer";
import { buildOpusHead } from "../../src/editor/webmAudioTrack";
import { motionTiming } from "../../src/editor/layerMotion";
import { blank, layer } from "../../src/editor/model";
import { computeTransitionGeometry, easeTransitionProgress } from "../../src/editor/motionTransitions";
import { buildWebm, encodeEbmlVintSize } from "../../src/editor/webmMuxer";

/** Crea un lienzo RGBA sólido de `width × height` con el color indicado (0..255). */
function solidRgba(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Cuenta cuántas veces aparece una secuencia de bytes dentro de un buffer. */
function countSubsequence(haystack: Uint8Array, needle: readonly number[]): number {
  let hits = 0;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let ok = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) hits += 1;
  }
  return hits;
}

test("encodeEbmlVintSize y buildWebm generan un contenedor EBML/WebM válido con clusters y códec", () => {
  // 1 byte VINT (0..126) y 2 bytes VINT (127..16382).
  assert.deepEqual([...encodeEbmlVintSize(5)], [0x85]);
  assert.deepEqual([...encodeEbmlVintSize(127)], [0x40, 0x7f]);
  assert.deepEqual([...encodeEbmlVintSize(300)], [0x41, 0x2c]);

  const bytes = buildWebm(
    [
      { data: new Uint8Array([0x10, 0x20, 0x30, 0x40]), timestampUs: 0, isKeyFrame: true },
      { data: new Uint8Array([0x50, 0x60]), timestampUs: 33_333, isKeyFrame: false },
      { data: new Uint8Array([0x70, 0x80, 0x90]), timestampUs: 2_000_000, isKeyFrame: true },
    ],
    { width: 640, height: 800, codec: "V_VP8", durationMs: 2500 },
  );

  // Firma mágica EBML (`1A 45 DF A3`).
  assert.deepEqual([...bytes.slice(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  const ascii = new TextDecoder("latin1").decode(bytes);
  assert.match(ascii, /webm/);
  assert.match(ascii, /V_VP8/);
  assert.match(ascii, /Qroma Studio/);
  // Deben haberse emitido 2 Clusters (el segundo se abrió al llegar el keyframe de 2 s).
  assert.equal(countSubsequence(bytes, [0x1f, 0x43, 0xb6, 0x75]), 2);
});

test("buildGif genera GIF89a válido, colapsa cuadros idénticos y recorta rectángulos modificados", () => {
  const w = 16;
  const h = 16;
  const frame0 = solidRgba(w, h, 255, 255, 255);
  // Cuadro 1: igual al cuadro 0 (debe fusionarse sumando su duración).
  const frame1 = solidRgba(w, h, 255, 255, 255);
  // Cuadro 2: solo cambia un bloque 4×4 en la esquina inferior derecha.
  const frame2 = solidRgba(w, h, 255, 255, 255);
  for (let y = 10; y < 14; y += 1) {
    for (let x = 10; x < 14; x += 1) {
      const o = (y * w + x) * 4;
      frame2[o] = 37;
      frame2[o + 1] = 99;
      frame2[o + 2] = 235;
    }
  }

  const gif = buildGif(
    [
      { rgba: frame0, delayMs: 80 },
      { rgba: frame1, delayMs: 80 },
      { rgba: frame2, delayMs: 100 },
    ],
    { width: w, height: h, loopCount: 0 },
  );

  // Cabecera GIF89a y trailer `;` (`0x3B`).
  assert.equal(new TextDecoder("ascii").decode(gif.slice(0, 6)), "GIF89a");
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.match(new TextDecoder("latin1").decode(gif), /NETSCAPE2\.0/);
  // Aunque se pasaron 3 cuadros, el cuadro 1 era idéntico al 0: solo deben quedar 2 Graphic Control Extensions (`21 F9 04`).
  assert.equal(countSubsequence(gif, [0x21, 0xf9, 0x04]), 2);
  // El primer GCE debe haber sumado 8 + 8 = 16 centésimas de segundo (0x10 0x00).
  const firstGce = gif.findIndex((_, i) => gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 0x04);
  assert.ok(firstGce > 0);
  assert.equal(gif[firstGce + 4] | (gif[firstGce + 5] << 8), 16);
});

/** Decodificador GIF89a + LZW estándar para validar ida y vuelta píxel por píxel en pruebas unitarias. */
function decodeGifFrames(bytes: Uint8Array): { width: number; height: number; frames: Uint8Array[] } {
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  const palette = bytes.slice(13, 13 + 256 * 3);
  let pos = 13 + 256 * 3;
  const canvas = new Uint8Array(width * height * 3);
  const frames: Uint8Array[] = [];

  while (pos < bytes.length && bytes[pos] !== 0x3b) {
    if (bytes[pos] === 0x21) {
      // Salta bloques de extensión (NETSCAPE2.0 / GCE) avanzando por sus sub-bloques.
      pos += 2;
      while (bytes[pos] !== 0) pos += 1 + bytes[pos];
      pos += 1;
      continue;
    }
    if (bytes[pos] !== 0x2c) throw Error(`Bloque GIF inesperado: 0x${bytes[pos].toString(16)}`);
    const left = bytes[pos + 1] | (bytes[pos + 2] << 8);
    const top = bytes[pos + 3] | (bytes[pos + 4] << 8);
    const fw = bytes[pos + 5] | (bytes[pos + 6] << 8);
    const fh = bytes[pos + 7] | (bytes[pos + 8] << 8);
    pos += 10;
    const minCodeSize = bytes[pos];
    pos += 1;

    // Reúne todos los sub-bloques LZW del cuadro.
    const lzwBytes: number[] = [];
    while (bytes[pos] !== 0) {
      const len = bytes[pos];
      pos += 1;
      for (let i = 0; i < len; i += 1) lzwBytes.push(bytes[pos + i]);
      pos += len;
    }
    pos += 1;

    // Decodifica LZW estándar GIF (clearCode = 256, EOI = 257, incremento de tamaño al completar `1 << codeSize`).
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let dict: number[][] = [];
    const resetDict = () => {
      dict = Array.from({ length: clearCode }, (_, i) => [i]);
      dict.push([], []); // clearCode, eoiCode
      codeSize = minCodeSize + 1;
    };
    resetDict();

    let bitPos = 0;
    const readCode = () => {
      let code = 0;
      for (let b = 0; b < codeSize; b += 1) {
        const byteIdx = bitPos >> 3;
        const bit = (lzwBytes[byteIdx] >> (bitPos & 7)) & 1;
        code |= bit << b;
        bitPos += 1;
      }
      return code;
    };

    const indices: number[] = [];
    let prev: number[] | null = null;
    while (true) {
      const code = readCode();
      if (code === eoiCode) break;
      if (code === clearCode) {
        resetDict();
        prev = null;
        continue;
      }
      let entry: number[];
      if (code < dict.length) {
        entry = dict[code];
      } else if (code === dict.length && prev) {
        entry = [...prev, prev[0]];
      } else {
        throw Error(`Código LZW inválido ${code} (diccionario=${dict.length})`);
      }
      for (const idx of entry) indices.push(idx);
      if (prev && dict.length < 4096) {
        dict.push([...prev, entry[0]]);
        if (dict.length === (1 << codeSize) && codeSize < 12) {
          codeSize += 1;
        }
      }
      prev = entry;
    }

    assert.equal(indices.length, fw * fh, "La cantidad de píxeles decodificados debe coincidir con el cuadro");
    for (let y = 0; y < fh; y += 1) {
      for (let x = 0; x < fw; x += 1) {
        const idx = indices[y * fw + x];
        const dst = ((top + y) * width + (left + x)) * 3;
        canvas[dst] = palette[idx * 3];
        canvas[dst + 1] = palette[idx * 3 + 1];
        canvas[dst + 2] = palette[idx * 3 + 2];
      }
    }
    frames.push(new Uint8Array(canvas));
  }
  return { width, height, frames };
}

test("buildGif supera prueba de ida y vuelta LZW (>4096 códigos) con precisión de color sin ranuras negras fantasma", () => {
  const w = 96;
  const h = 96;
  // Cuadro 0: alta entropía con degradado pastel y franjas (obliga a subir LZW de 9 a 12 bits y reiniciar tabla).
  const f0 = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      f0[o] = 180 + ((x * 3 + y) % 70);
      f0[o + 1] = 140 + ((x + y * 5) % 90);
      f0[o + 2] = 190 + (((x ^ y) * 7) % 60);
      f0[o + 3] = 255;
    }
  }
  // Cuadro 1: cambia un bloque central a azul marca (#2563eb).
  const f1 = new Uint8ClampedArray(f0);
  for (let y = 30; y < 60; y += 1) {
    for (let x = 30; x < 60; x += 1) {
      const o = (y * w + x) * 4;
      f1[o] = 37;
      f1[o + 1] = 99;
      f1[o + 2] = 235;
    }
  }

  const gif = buildGif(
    [
      { rgba: f0, delayMs: 67 },
      { rgba: f1, delayMs: 67 },
    ],
    { width: w, height: h },
  );
  const decoded = decodeGifFrames(gif);
  assert.equal(decoded.width, w);
  assert.equal(decoded.height, h);
  assert.equal(decoded.frames.length, 2);

  // Verifica que el centro del cuadro 1 recuperó fielmente el azul marca (#2563eb) dentro de tolerancia RGB555.
  const centerIdx = (45 * w + 45) * 3;
  assert.ok(Math.abs(decoded.frames[1][centerIdx] - 37) <= 12);
  assert.ok(Math.abs(decoded.frames[1][centerIdx + 1] - 99) <= 12);
  assert.ok(Math.abs(decoded.frames[1][centerIdx + 2] - 235) <= 12);
});

test("planMotionExportDimensions y planMotionExportTimeline preparan dimensiones pares y línea de tiempo", () => {
  // WebM fuerza ancho y alto pares incluso con proporciones impares.
  const webmDims = planMotionExportDimensions(1081, 1351, "webm", 1080);
  assert.equal(webmDims.width % 2, 0);
  assert.equal(webmDims.height % 2, 0);
  assert.ok(webmDims.height <= 1080);

  assert.equal(motionExportFileName("Mi carrusel / 01", "webm"), "mi-carrusel-01.webm");
  assert.equal(motionExportFileName("Reescribir el oficio · Animado", "mp4"), "reescribir-el-oficio-animado.mp4");
  assert.equal(motionExportFileName("KPI", "gif"), "kpi.gif");
  assert.equal(motionExportFileName("   · · ·   ", "mp4"), "animacion.mp4");
  assert.ok(recommendedWebmBitrate(1080, 1350, 30) >= 1_200_000);

  const staticDoc = blank("Estático", 1080, 1350);
  assert.throws(() => planMotionExportTimeline([staticDoc], { format: "webm" }), /animación/i);

  const slide1 = {
    ...blank("Lámina 1", 1080, 1350),
    layers: [
      blank("Lámina 1", 1080, 1350).layers[0],
      layer("badge", "Tarjeta", { motion: { entrance: "fadeUp", step: 1 } }),
    ],
  };
  const planSingle = planMotionExportTimeline([slide1], { format: "webm", fps: 30 });
  assert.equal(planSingle.fps, 30);
  assert.equal(planSingle.frames[0]?.slideIndex, 0);
  assert.equal(planSingle.frames[0]?.timestampUs, 0);
  assert.ok(planSingle.frames.length >= 60);

  // Contrato preparado para Fase 2: múltiples láminas encadenan marcas de tiempo crecientes sin solaparse.
  const slide2 = {
    ...blank("Lámina 2", 1080, 1350),
    layers: [
      blank("Lámina 2", 1080, 1350).layers[0],
      layer("graphic", "KPI", { style: "progressRing", motion: { dataReveal: true, step: 0 } }),
    ],
  };
  const planSeries = planMotionExportTimeline([slide1, slide2], { format: "gif", fps: 12 });
  assert.ok(planSeries.frames.some((f) => f.slideIndex === 0));
  assert.ok(planSeries.frames.some((f) => f.slideIndex === 1));
  for (let i = 1; i < planSeries.frames.length; i += 1) {
    assert.ok(planSeries.frames[i].timestampUs > planSeries.frames[i - 1].timestampUs);
  }
});

test("computeTransitionGeometry calcula fade, push y wipe con curva easeInOutCubic sin salir de límites", () => {
  assert.equal(easeTransitionProgress(-0.5), 0);
  assert.equal(easeTransitionProgress(0), 0);
  assert.equal(easeTransitionProgress(0.5), 0.5);
  assert.equal(easeTransitionProgress(1), 1);
  assert.equal(easeTransitionProgress(2), 1);

  const fadeMid = computeTransitionGeometry("fade", 0.5, 1080);
  assert.equal(fadeMid.prevX, 0);
  assert.equal(fadeMid.nextX, 0);
  assert.equal(fadeMid.nextAlpha, 0.5);
  assert.equal(fadeMid.nextClipWidth, null);

  const pushMid = computeTransitionGeometry("push", 0.5, 1000);
  assert.equal(pushMid.prevX, -500);
  assert.equal(pushMid.nextX, 500);
  assert.equal(pushMid.nextAlpha, 1);

  const wipeMid = computeTransitionGeometry("wipe", 0.5, 800);
  assert.equal(wipeMid.nextClipWidth, 400);
  assert.equal(wipeMid.prevX, 0);
});

test("planMotionExportTimeline encadena series estáticas y mixtas respetando prioridad de transiciones y topes", () => {
  // Una serie de 2+ láminas estáticas sí es válida como video/GIF con pausa y transiciones.
  const s1 = {
    ...blank("Portada", 1080, 1350),
    id: "slide-1",
    series: { id: "carrusel", name: "Carrusel", order: 1, transition: "fade" as const },
  };
  const s2 = {
    ...blank("Datos", 1080, 1350),
    id: "slide-2",
    series: { id: "carrusel", name: "Carrusel", order: 2, transition: "push" as const, autoAdvanceSeconds: 3 },
    layers: [
      blank("Datos", 1080, 1350).layers[0],
      layer("graphic", "Anillo", { style: "progressRing", motion: { dataReveal: true, step: 0 } }),
    ],
  };
  const s3 = {
    ...blank("Cierre", 1080, 1350),
    id: "slide-3",
    series: { id: "carrusel", name: "Carrusel", order: 3 },
  };

  const plan = planMotionExportTimeline([s1, s2, s3], {
    format: "webm",
    fps: 24,
    transition: "wipe",
    slideOverrides: { "slide-3": { transition: "fade", autoAdvanceSeconds: 1.5 } },
  });

  assert.equal(plan.slideCount, 3);
  // Lámina 1 nunca lleva transición de entrada aunque doc.series.transition sea "fade".
  assert.equal(plan.slides[0].transition, "none");
  assert.equal(plan.slides[0].durationMs, 2400);
  // Lámina 2 respeta su metadato `doc.series.transition` ("push") y `autoAdvanceSeconds` (3 s).
  assert.equal(plan.slides[1].transition, "push");
  assert.equal(plan.slides[1].durationMs, 3000);
  // Lámina 3 respeta el override del diálogo ("fade", 1.5 s) por encima del global ("wipe").
  assert.equal(plan.slides[2].transition, "fade");
  assert.equal(plan.slides[2].durationMs, 1500);

  // Los cuadros de transición de la lámina 2 tienen progreso estrictamente en (0, 1) sin duplicar extremos.
  const slide2Transitions = plan.frames.filter((f) => f.slideIndex === 1 && f.transition);
  assert.ok(slide2Transitions.length >= 1);
  assert.equal(slide2Transitions[0].transition?.kind, "push");
  assert.ok(slide2Transitions[0].transition!.progress > 0 && slide2Transitions[0].transition!.progress < 1);
  assert.ok(slide2Transitions.at(-1)!.transition!.progress > 0 && slide2Transitions.at(-1)!.transition!.progress < 1);

  // Los topes de cuadros distinguen MP4/WebM (9000) de GIF (360) y avisan sugiriendo MP4/WebM cuando GIF se excede.
  assert.equal(maxFramesForMotionFormat("webm"), 9000);
  assert.equal(maxFramesForMotionFormat("gif"), 360);
  const longSeries = Array.from({ length: 12 }, (_, idx) => ({
    ...blank(`Lámina ${idx + 1}`, 1080, 1080),
    id: `long-${idx + 1}`,
  }));
  assert.throws(
    () => planMotionExportTimeline(longSeries, { format: "gif", fps: 15 }),
    /360 cuadros para GIF.*WebM/,
  );
  // La misma serie de 12 láminas sí entra cómodamente en WebM y sin deriva acumulada en microsegundos.
  const webmLong = planMotionExportTimeline(longSeries, { format: "webm", fps: 24 });
  assert.equal(webmLong.slideCount, 12);
  const lastFrame = webmLong.frames.at(-1)!;
  assert.equal(lastFrame.timestampUs + lastFrame.durationUs, Math.round((webmLong.frames.length * 1_000_000) / 24));

  // Un `autoAdvanceSeconds` más corto que las entradas de la lámina se extiende para no cortar la gráfica a medias,
  // un override `null` vuelve al ritmo natural y valores NaN en fps/maxDimension caen al valor seguro por defecto.
  const slowAnimated = {
    ...blank("Gráfica larga", 1080, 1350),
    id: "slow-slide",
    series: { id: "carrusel", name: "Carrusel", order: 2, autoAdvanceSeconds: 5 },
    layers: [
      blank("Gráfica larga", 1080, 1350).layers[0],
      layer("graphic", "Anillo", { style: "progressRing", motion: { dataReveal: true, step: 8 } }),
    ],
  };
  const extendedPlan = planMotionExportTimeline([s1, slowAnimated], {
    format: "webm",
    fps: Number.NaN,
    maxDimension: Number.NaN,
    slideOverrides: { "slow-slide": { autoAdvanceSeconds: 0.6 } },
  });
  assert.equal(extendedPlan.fps, 30);
  assert.equal(extendedPlan.height, 1080);
  // step 8 + dataReveal + 300 ms mínimo de lectura, aunque se pidió 0.6 s.
  const expectedEntranceEnd = 8 * motionTiming.staggerMs + motionTiming.dataRevealMs;
  assert.ok(extendedPlan.slides[1].durationMs >= expectedEntranceEnd + 300);

  const manualResetPlan = planMotionExportTimeline([s1, slowAnimated], {
    format: "webm",
    fps: 24,
    slideOverrides: { "slow-slide": { autoAdvanceSeconds: null } },
  });
  // Al pasar null en override, ignora `series.autoAdvanceSeconds: 5` y usa la duración natural.
  assert.equal(manualResetPlan.slides[1].durationMs, expectedEntranceEnd + motionTiming.defaultHoldMs);

  // Fase 3: `speedMultiplier` y `doc.motion.speed` escalan duración de capas y ventana de transición.
  const normalPlan = planMotionExportTimeline([s1, slowAnimated], {
    format: "webm",
    fps: 24,
    transition: "fade",
    slideOverrides: { "slow-slide": { autoAdvanceSeconds: null } },
  });
  const fasterPlan = planMotionExportTimeline([s1, slowAnimated], {
    format: "webm",
    fps: 24,
    transition: "fade",
    speedMultiplier: 1.5,
    slideOverrides: { "slow-slide": { autoAdvanceSeconds: null } },
  });
  assert.ok(fasterPlan.slides[1].durationMs < normalPlan.slides[1].durationMs);
  const normalTransFrames = normalPlan.frames.filter((f) => f.slideIndex === 1 && f.transition).length;
  const fasterTransFrames = fasterPlan.frames.filter((f) => f.slideIndex === 1 && f.transition).length;
  assert.ok(fasterTransFrames < normalTransFrames);

  // Fase 4: `speedMultiplier` también escala `doc.series.autoAdvanceSeconds` heredado,
  // pero respeta un `autoAdvanceSeconds` explícito fijado en `options` o `slideOverrides`.
  const inheritedNormal = planMotionExportTimeline([s1, slowAnimated], { format: "webm", fps: 24 });
  const inheritedFast = planMotionExportTimeline([s1, slowAnimated], { format: "webm", fps: 24, speedMultiplier: 1.25 });
  assert.equal(inheritedNormal.slides[1].durationMs, 5000);
  assert.equal(inheritedFast.slides[1].durationMs, 4000);

  const explicitAdvance = planMotionExportTimeline([s1, slowAnimated], {
    format: "webm",
    fps: 24,
    speedMultiplier: 1.25,
    slideOverrides: { "slow-slide": { autoAdvanceSeconds: 5 } },
  });
  assert.equal(explicitAdvance.slides[1].durationMs, 5000);
});

test("Fase 5 Lote 2: buildMp4 genera un contenedor ISO BMFF fast-start (moov antes de mdat) con stco exacto", () => {
  // Simula SPS (tipo 7), PPS (tipo 8) y 2 cuadros IDR/P en formato Annex-B para probar además la conversión a AVCC.
  const sps = new Uint8Array([0x67, 0x4d, 0x40, 0x28, 0x9a, 0x64]);
  const pps = new Uint8Array([0x68, 0xee, 0x3c, 0x80]);
  const idr = new Uint8Array([0x65, 0x88, 0x84, 0x00, 0x10]);
  const pFrame = new Uint8Array([0x41, 0x9a, 0x22, 0x11]);
  const startCode = new Uint8Array([0x00, 0x00, 0x00, 0x01]);
  const annexBFrame0 = new Uint8Array([...startCode, ...sps, ...startCode, ...pps, ...startCode, ...idr]);
  const annexBFrame1 = new Uint8Array([...startCode, ...pFrame]);

  assert.equal(splitAnnexBNalus(annexBFrame0).length, 3);
  const avcC = buildAvcDecoderConfig(sps, pps);
  assert.equal(avcC[0], 0x01);
  assert.equal(avcC[1], 0x4d);

  const mp4 = buildMp4([
    { data: annexBFrame0, timestampUs: 0, durationUs: 33333, isKeyFrame: true },
    { data: annexBFrame1, timestampUs: 33333, durationUs: 33334, isKeyFrame: false },
  ], { width: 1080, height: 1350 });

  // Verifica estructura de nivel superior: ftyp -> moov -> mdat (fast-start).
  const view = new DataView(mp4.buffer, mp4.byteOffset, mp4.byteLength);
  const readType = (offset: number) => String.fromCharCode(mp4[offset + 4], mp4[offset + 5], mp4[offset + 6], mp4[offset + 7]);
  const ftypSize = view.getUint32(0, false);
  assert.equal(readType(0), "ftyp");
  const moovOffset = ftypSize;
  const moovSize = view.getUint32(moovOffset, false);
  assert.equal(readType(moovOffset), "moov");
  const mdatOffset = moovOffset + moovSize;
  const mdatSize = view.getUint32(mdatOffset, false);
  assert.equal(readType(mdatOffset), "mdat");
  assert.equal(mdatOffset + mdatSize, mp4.length);

  // Confirma presencia de avc1, avcC, pasp y stco dentro de moov y payload AVCC exacto en mdat.
  const moovAscii = Buffer.from(mp4.subarray(moovOffset, mdatOffset)).toString("latin1");
  assert.ok(moovAscii.includes("avc1"));
  assert.ok(moovAscii.includes("avcC"));
  assert.ok(moovAscii.includes("pasp"));
  assert.ok(moovAscii.includes("stco"));
  assert.equal(view.getUint32(mdatOffset + 8, false), idr.length);
  assert.equal(mp4[mdatOffset + 12], 0x65);

  // Regresión: un cuadro AVCC cuya NALU mide entre 256 y 511 bytes empieza por `00 00 01 xx`
  // y NO debe confundirse jamás con un código de inicio Annex-B de 3 bytes.
  const avcc300 = new Uint8Array(4 + 300);
  new DataView(avcc300.buffer).setUint32(0, 300, false); // bytes 0..3 = 00 00 01 2c
  avcc300[4] = 0x41;
  avcc300.fill(0xab, 5);
  const mp4Avcc = buildMp4([
    { data: avcc300, timestampUs: 0, durationUs: 33333, isKeyFrame: true },
  ], { width: 640, height: 640, avcDecoderConfig: avcC });
  const avccView = new DataView(mp4Avcc.buffer, mp4Avcc.byteOffset, mp4Avcc.byteLength);
  const avccMdatOffset = avccView.getUint32(0, false) + avccView.getUint32(avccView.getUint32(0, false), false);
  // Debe conservar los 304 bytes exactos intactos dentro de mdat (cabecera 8 + 304 = 312).
  assert.equal(avccView.getUint32(avccMdatOffset, false), 8 + avcc300.length);
  assert.equal(avccView.getUint32(avccMdatOffset + 8, false), 300);
  assert.equal(mp4Avcc[avccMdatOffset + 12], 0x41);

  // `planMotionExportDimensions` redondea a enteros pares también para `mp4`.
  const dims = planMotionExportDimensions(1081, 1351, "mp4", 1080);
  assert.equal(dims.width % 2, 0);
  assert.equal(dims.height % 2, 0);

  // El último cuadro de cualquier lámina no-loop alcanza exactamente `slideDurationMs` para cerrar `exit` sin fantasmas.
  const exitDoc = {
    ...blank("Salida", 640, 640),
    layers: [
      blank("Salida", 640, 640).layers[0],
      layer("text", "Titular", {
        x: 40, y: 80, width: 560, height: 100, text: "$200 M", fontSize: 60,
        motion: { entrance: "fadeUp", countUp: true, exit: "fadeDown", step: 0 },
      }),
    ],
  };
  const exitPlan = planMotionExportTimeline([exitDoc], { format: "mp4", fps: 30 });
  const lastFrame = exitPlan.frames[exitPlan.frames.length - 1];
  assert.equal(lastFrame.slideTimeMs, lastFrame.slideDurationMs);
});

test("Fase 6 Lote 3: audioTrack envolventes y muxing de 2 pistas en MP4 (AAC y Opus) y WebM (A_OPUS)", () => {
  // 1. Envolvente de audio acota fadeIn + fadeOut en clips cortos y lleva los extremos a silencio.
  const shortPlan = resolveAudioEnvelopePlan(0.8, { volume: 0.5, fadeInSeconds: 0.5, fadeOutSeconds: 2 });
  assert.ok(shortPlan.fadeInSeconds + shortPlan.fadeOutSeconds <= 0.8 + 1e-6);
  const ones = new Float32Array(4800).fill(1); // 0.1 s a 48 kHz
  const shaped = applyAudioEnvelope(ones, 48000, { volume: 0.8, fadeInSeconds: 0.02, fadeOutSeconds: 0.02 });
  assert.equal(shaped[0], 0);
  assert.ok(Math.abs(shaped[2400]! - 0.8) < 1e-4);
  assert.equal(shaped[shaped.length - 1], 0);

  // 2. Cabeceras estándar AAC AudioSpecificConfig, dOps (19 B) y OpusHead (19 B).
  assert.deepEqual([...buildAacAudioSpecificConfig(48000, 2)], [0x11, 0x90]);
  const dops = buildOpusDopsBox(2, 48000, 312);
  assert.equal(dops.length, 19);
  assert.equal(Buffer.from(dops.subarray(4, 8)).toString("ascii"), "dOps");
  assert.equal(dops[8], 0); // versión ISO BMFF = 0
  assert.equal(new DataView(dops.buffer).getUint16(10, false), 312);
  const opusHead = buildOpusHead(2, 48000, 312);
  assert.equal(opusHead.length, 19);
  assert.equal(Buffer.from(opusHead.subarray(0, 8)).toString("ascii"), "OpusHead");
  assert.equal(new DataView(opusHead.buffer).getUint16(10, true), 312);

  // 3. MP4 con pista de video + pista de audio AAC-LC (`mp4a` + `esds`, fast-start).
  const sps = new Uint8Array([0x67, 0x4d, 0x40, 0x28, 0x9a, 0x62]);
  const pps = new Uint8Array([0x68, 0xee, 0x3c, 0x80]);
  const avcC = buildAvcDecoderConfig(sps, pps);
  const idr = new Uint8Array([0x65, 0x88, 0x84, 0x21]);
  const videoChunk = { data: new Uint8Array([0, 0, 0, 4, ...idr]), timestampUs: 0, durationUs: 33_333, isKeyFrame: true };
  const aacPayload = new Uint8Array([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);
  const mp4Aac = buildMp4([videoChunk], {
    width: 640, height: 640, avcDecoderConfig: avcC,
    audioTrack: {
      codec: "aac", sampleRate: 48000, channels: 2, preSkip: 0,
      decoderConfig: new Uint8Array([0x11, 0x90]),
      chunks: [{ data: aacPayload, timestampUs: 0, durationUs: 21_333 }],
    },
  });
  const mp4AacAscii = Buffer.from(mp4Aac).toString("latin1");
  assert.ok(mp4AacAscii.includes("mp4a"));
  assert.ok(mp4AacAscii.includes("esds"));
  assert.ok(mp4AacAscii.includes("soun"));
  assert.ok(mp4AacAscii.includes("smhd"));
  assert.ok(mp4AacAscii.indexOf("moov") < mp4AacAscii.indexOf("mdat"));
  assert.equal(countSubsequence(mp4Aac, [...Buffer.from("trak")]), 2);

  // 4. MP4 con pista de video + pista de audio Opus (`Opus` + `dOps`, fast-start).
  const opusPayload = new Uint8Array([0xfc, 0xff, 0xfe]);
  const mp4Opus = buildMp4([videoChunk], {
    width: 640, height: 640, avcDecoderConfig: avcC,
    audioTrack: {
      codec: "opus", sampleRate: 48000, channels: 2, preSkip: 312,
      chunks: [{ data: opusPayload, timestampUs: 0, durationUs: 20_000 }],
    },
  });
  const mp4OpusAscii = Buffer.from(mp4Opus).toString("latin1");
  assert.ok(mp4OpusAscii.includes("Opus"));
  assert.ok(mp4OpusAscii.includes("dOps"));
  assert.ok(mp4OpusAscii.indexOf("moov") < mp4OpusAscii.indexOf("mdat"));
  assert.equal(countSubsequence(mp4Opus, [...Buffer.from("trak")]), 2);

  // 5. WebM con pista de video + pista de audio Opus (`A_OPUS` + `OpusHead` + SimpleBlocks 0x81 y 0x82).
  const webm = buildWebm(
    [{ data: new Uint8Array([0x10, 0x20, 0x30]), timestampUs: 0, isKeyFrame: true }],
    {
      width: 640, height: 640, codec: "V_VP8", durationMs: 1000,
      audioTrack: {
        codec: "opus", sampleRate: 48000, channels: 2, preSkip: 312,
        chunks: [{ data: opusPayload, timestampUs: 0, durationUs: 20_000 }],
      },
    },
  );
  const webmAscii = Buffer.from(webm).toString("latin1");
  assert.ok(webmAscii.includes("A_OPUS"));
  assert.ok(webmAscii.includes("OpusHead"));
  // SimpleBlock pista 1 (`0x81 0x00 0x00 0x80`) y pista 2 (`0x82 0x00 0x00 0x80`).
  assert.equal(countSubsequence(webm, [0x81, 0x00, 0x00, 0x80]), 1);
  assert.equal(countSubsequence(webm, [0x82, 0x00, 0x00, 0x80]), 1);
});

test("parseAdtsFrames extrae tramas crudas AAC-LC (7 B y 9 B con CRC) y encodePcmToAacWasm genera MP4 mp4a/esds real", async () => {
  // 1. Prueba del analizador ADTS puro con una trama sin CRC (7 B) y una con CRC (9 B).
  const payloadA = new Uint8Array([0x21, 0x10, 0x04, 0x60]);
  const frameLenA = 7 + payloadA.length;
  const adtsA = new Uint8Array([
    0xff, 0xf1, 0x4c, 0x80 | ((frameLenA >>> 11) & 0x03), (frameLenA >>> 3) & 0xff, ((frameLenA & 0x07) << 5) | 0x1f, 0xfc,
    ...payloadA,
  ]);
  const payloadB = new Uint8Array([0x21, 0x00, 0x49, 0x90, 0x02]);
  const frameLenB = 9 + payloadB.length;
  const adtsB = new Uint8Array([
    0xff, 0xf0, 0x4c, 0x80 | ((frameLenB >>> 11) & 0x03), (frameLenB >>> 3) & 0xff, ((frameLenB & 0x07) << 5) | 0x1f, 0xfc,
    0xaa, 0xbb, // CRC de 16 bits
    ...payloadB,
  ]);
  const combined = new Uint8Array(adtsA.length + adtsB.length);
  combined.set(adtsA, 0);
  combined.set(adtsB, adtsA.length);
  const extracted = parseAdtsFrames(combined);
  assert.equal(extracted.length, 2);
  assert.deepEqual([...extracted[0]!], [...payloadA]);
  assert.deepEqual([...extracted[1]!], [...payloadB]);
  assert.throws(() => parseAdtsFrames(new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])), /sincronización/i);

  // 2. Codificación real en WebAssembly (FFmpeg AAC-LC) de 0.5 s estéreo a 48 kHz lista para mp4Muxer.
  const sr = 48_000;
  const totalFrames = sr / 2;
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i += 1) {
    left[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.4;
    right[i] = Math.sin((2 * Math.PI * 554.37 * i) / sr) * 0.4;
  }
  const encoded = await encodePcmToAacWasm({
    channels: [left, right],
    sampleRate: sr,
    numberOfChannels: 2,
    totalFrames,
  });
  assert.equal(encoded.codec, "aac");
  assert.equal(encoded.sampleRate, 48_000);
  assert.equal(encoded.channels, 2);
  assert.deepEqual([...encoded.decoderConfig!], [0x11, 0x90]);
  assert.ok(encoded.chunks.length >= 22 && encoded.chunks.length <= 26);
  assert.ok(encoded.chunks.every((c) => c.data.length > 0 && c.durationUs === 21_333));
});

test("Fase 7 Lote 1: computeTransitionGeometry calcula slideUp vertical y zoom suave sin saltos", () => {
  const slideUpMid = computeTransitionGeometry("slideUp", 0.5, 1080, 1350);
  assert.equal(slideUpMid.prevX, 0);
  assert.equal(slideUpMid.nextX, 0);
  assert.equal(slideUpMid.prevY, -675);
  assert.equal(slideUpMid.nextY, 675);
  assert.equal(slideUpMid.nextAlpha, 1);

  const slideUpEnd = computeTransitionGeometry("slideUp", 1, 1080, 1350);
  assert.equal(slideUpEnd.prevY, -1350);
  assert.equal(slideUpEnd.nextY, 0);

  const zoomMid = computeTransitionGeometry("zoom", 0.5, 1080, 1350);
  assert.ok(Math.abs(zoomMid.prevScale - 1.03) < 1e-6);
  assert.ok(Math.abs(zoomMid.nextScale - 0.97) < 1e-6);
  assert.equal(zoomMid.nextAlpha, 0.5);

  const zoomEnd = computeTransitionGeometry("zoom", 1, 1080, 1350);
  assert.equal(zoomEnd.nextScale, 1);
  assert.equal(zoomEnd.nextAlpha, 1);

  // Auditoría Lote 3: una lámina con solo fondo vivo (`ambientBackground`) sí planifica línea de tiempo exportable.
  const onlyAmbient = blank("Solo aurora viva", 720, 720);
  onlyAmbient.layers[0] = { ...onlyAmbient.layers[0]!, style: "backgroundAurora" };
  onlyAmbient.motion = { ambientBackground: "drift" };
  const ambientPlan = planMotionExportTimeline([onlyAmbient], { format: "mp4", fps: 24 });
  assert.equal(ambientPlan.totalDurationMs, 8000);
  assert.ok(ambientPlan.frames.length >= 190);
});
