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

  assert.equal(motionExportFileName("Mi carrusel / 01", "webm"), "Mi carrusel - 01.webm");
  assert.equal(motionExportFileName("KPI", "gif"), "KPI.gif");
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

  // Los topes de cuadros distinguen WebM (1800) de GIF (360) y avisan sugiriendo WebM cuando GIF se excede.
  assert.equal(maxFramesForMotionFormat("webm"), 1800);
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
