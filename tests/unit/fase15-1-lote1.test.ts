import assert from "node:assert/strict";
import test from "node:test";
import { buildAvcDecoderConfig, buildMp4, type Mp4EncodedChunk } from "../../src/editor/mp4Muxer.ts";
import { buildMp4StscBox } from "../../src/editor/mp4AudioTrack.ts";

/** Lector minimalista de cajas ISO BMFF para inspeccionar `moov`, `trak`, `stsc`, `stco` y `mdat`. */
function readChildBoxes(buf: Uint8Array, start: number, end: number): Array<{ type: string; start: number; dataStart: number; end: number }> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const boxes: Array<{ type: string; start: number; dataStart: number; end: number }> = [];
  let pos = start;
  while (pos + 8 <= end) {
    const size = view.getUint32(pos, false);
    if (size < 8 || pos + size > end) break;
    const type = String.fromCharCode(buf[pos + 4]!, buf[pos + 5]!, buf[pos + 6]!, buf[pos + 7]!);
    boxes.push({ type, start: pos, dataStart: pos + 8, end: pos + size });
    pos += size;
  }
  return boxes;
}

/** Extrae las tablas `stsc`, `stsz` y `stco` de una caja `trak` concreta. */
function parseTrackSampleTables(buf: Uint8Array, trak: { dataStart: number; end: number }) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const mdia = readChildBoxes(buf, trak.dataStart, trak.end).find((b) => b.type === "mdia")!;
  const minf = readChildBoxes(buf, mdia.dataStart, mdia.end).find((b) => b.type === "minf")!;
  const stbl = readChildBoxes(buf, minf.dataStart, minf.end).find((b) => b.type === "stbl")!;
  const children = readChildBoxes(buf, stbl.dataStart, stbl.end);

  const stscBox = children.find((b) => b.type === "stsc")!;
  const stscCount = view.getUint32(stscBox.dataStart + 4, false);
  const stsc: Array<{ firstChunk: number; samplesPerChunk: number; sdi: number }> = [];
  for (let i = 0; i < stscCount; i += 1) {
    const base = stscBox.dataStart + 8 + i * 12;
    stsc.push({
      firstChunk: view.getUint32(base, false),
      samplesPerChunk: view.getUint32(base + 4, false),
      sdi: view.getUint32(base + 8, false),
    });
  }

  const stcoBox = children.find((b) => b.type === "stco")!;
  const stcoCount = view.getUint32(stcoBox.dataStart + 4, false);
  const stco: number[] = [];
  for (let i = 0; i < stcoCount; i += 1) {
    stco.push(view.getUint32(stcoBox.dataStart + 8 + i * 4, false));
  }

  const stszBox = children.find((b) => b.type === "stsz")!;
  const sampleCount = view.getUint32(stszBox.dataStart + 8, false);
  const sizes: number[] = [];
  for (let i = 0; i < sampleCount; i += 1) {
    sizes.push(view.getUint32(stszBox.dataStart + 12 + i * 4, false));
  }

  // Expande el número de muestras por cada chunk para comprobar que la suma iguala `sampleCount`.
  const expandedSamplesPerChunk: number[] = [];
  for (let c = 1; c <= stco.length; c += 1) {
    let spc = stsc[0]!.samplesPerChunk;
    for (const entry of stsc) {
      if (entry.firstChunk <= c) spc = entry.samplesPerChunk;
    }
    expandedSamplesPerChunk.push(spc);
  }
  return { stsc, stco, sizes, expandedSamplesPerChunk };
}

test("Fase 15.1 Lote 1 · buildMp4StscBox comprime chunks consecutivos iguales con RLE estándar", () => {
  const stsc = buildMp4StscBox([30, 30, 30, 15]);
  const view = new DataView(stsc.buffer, stsc.byteOffset, stsc.byteLength);
  // Header FullBox (12 B) + entryCount (4 B) + 2 entradas × 12 B = 40 B.
  assert.equal(stsc.length, 40);
  assert.equal(view.getUint32(12, false), 2);
  assert.equal(view.getUint32(16, false), 1);  // firstChunk = 1
  assert.equal(view.getUint32(20, false), 30); // samplesPerChunk = 30
  assert.equal(view.getUint32(28, false), 4);  // firstChunk = 4
  assert.equal(view.getUint32(32, false), 15); // samplesPerChunk = 15
});

test("Fase 15.1 Lote 1 · buildMp4 intercala chunks de video y audio de ~1 s en mdat con offsets exactos y fast-start", () => {
  const sps = new Uint8Array([0x67, 0x4d, 0x40, 0x28, 0x9a, 0x62]);
  const pps = new Uint8Array([0x68, 0xee, 0x3c, 0x80]);
  const avcC = buildAvcDecoderConfig(sps, pps);

  // 3.5 segundos de video a 10 fps = 35 cuadros con marcador único en el último byte.
  const videoChunks: Mp4EncodedChunk[] = Array.from({ length: 35 }, (_, i) => ({
    data: new Uint8Array([0, 0, 0, 4, 0x65, 0xaa, 0xbb, i & 0xff]),
    timestampUs: i * 100_000,
    durationUs: 100_000,
    isKeyFrame: i % 10 === 0,
  }));

  // 3.5 segundos de audio a ~25 paquetes/s = 88 paquetes con marcador 0xdd + índice.
  const audioChunks = Array.from({ length: 88 }, (_, i) => ({
    data: new Uint8Array([0x21, 0xdd, i & 0xff, 0x10]),
    timestampUs: i * 40_000,
    durationUs: 40_000,
  }));

  const mp4 = buildMp4(videoChunks, {
    width: 640,
    height: 640,
    avcDecoderConfig: avcC,
    audioTrack: {
      codec: "aac",
      sampleRate: 48000,
      channels: 2,
      preSkip: 0,
      bitrate: 128_000,
      decoderConfig: new Uint8Array([0x11, 0x90]),
      chunks: audioChunks,
    },
  });

  const topBoxes = readChildBoxes(mp4, 0, mp4.length);
  assert.deepEqual(topBoxes.map((b) => b.type), ["ftyp", "moov", "mdat"]);
  const moov = topBoxes[1]!;
  const mdat = topBoxes[2]!;
  const traks = readChildBoxes(mp4, moov.dataStart, moov.end).filter((b) => b.type === "trak");
  assert.equal(traks.length, 2);

  const videoTbl = parseTrackSampleTables(mp4, traks[0]!);
  const audioTbl = parseTrackSampleTables(mp4, traks[1]!);

  // 3.5 s deben dividirse en 4 chunks de ~1 s por pista (no 35/88 offsets sueltos ni 1 bloque gigante).
  assert.equal(videoTbl.stco.length, 4);
  assert.equal(audioTbl.stco.length, 4);
  assert.equal(videoTbl.expandedSamplesPerChunk.reduce((a, b) => a + b, 0), 35);
  assert.equal(audioTbl.expandedSamplesPerChunk.reduce((a, b) => a + b, 0), 88);

  // Los offsets en mdat deben alternar estrictamente: V0 < A0 < V1 < A1 < V2 < A2 < V3 < A3.
  for (let i = 0; i < 4; i += 1) {
    assert.ok(videoTbl.stco[i]! >= mdat.dataStart && videoTbl.stco[i]! < mdat.end);
    assert.ok(audioTbl.stco[i]! > videoTbl.stco[i]!, `Audio chunk ${i} debe ir justo después del video chunk ${i}`);
    if (i + 1 < 4) {
      assert.ok(videoTbl.stco[i + 1]! > audioTbl.stco[i]!, `Video chunk ${i + 1} debe ir después del audio chunk ${i}`);
    }
  }

  // Comprueba byte a byte que cada chunk apunta al inicio exacto de su primera muestra real.
  let vSampleIdx = 0;
  for (let c = 0; c < videoTbl.stco.length; c += 1) {
    const offset = videoTbl.stco[c]!;
    assert.equal(mp4[offset + 4], 0x65);
    assert.equal(mp4[offset + 7], vSampleIdx & 0xff);
    vSampleIdx += videoTbl.expandedSamplesPerChunk[c]!;
  }
  let aSampleIdx = 0;
  for (let c = 0; c < audioTbl.stco.length; c += 1) {
    const offset = audioTbl.stco[c]!;
    assert.equal(mp4[offset], 0x21);
    assert.equal(mp4[offset + 1], 0xdd);
    assert.equal(mp4[offset + 2], aSampleIdx & 0xff);
    aSampleIdx += audioTbl.expandedSamplesPerChunk[c]!;
  }
});

test("Fase 15.1 Lote 1 · buildMp4 sin audio usa un único chunk contiguo de video compacto", () => {
  const sps = new Uint8Array([0x67, 0x4d, 0x40, 0x28, 0x9a, 0x62]);
  const pps = new Uint8Array([0x68, 0xee, 0x3c, 0x80]);
  const avcC = buildAvcDecoderConfig(sps, pps);
  const videoChunks: Mp4EncodedChunk[] = Array.from({ length: 12 }, (_, i) => ({
    data: new Uint8Array([0, 0, 0, 4, 0x65, 0x01, 0x02, i]),
    timestampUs: i * 100_000,
    durationUs: 100_000,
    isKeyFrame: i === 0,
  }));

  const mp4 = buildMp4(videoChunks, { width: 640, height: 640, avcDecoderConfig: avcC });
  const topBoxes = readChildBoxes(mp4, 0, mp4.length);
  const traks = readChildBoxes(mp4, topBoxes[1]!.dataStart, topBoxes[1]!.end).filter((b) => b.type === "trak");
  assert.equal(traks.length, 1);
  const videoTbl = parseTrackSampleTables(mp4, traks[0]!);
  assert.equal(videoTbl.stco.length, 1);
  assert.equal(videoTbl.stco[0], topBoxes[2]!.dataStart);
  assert.deepEqual(videoTbl.expandedSamplesPerChunk, [12]);
});
