import assert from "node:assert/strict";
import test from "node:test";
import { buildWebm, type WebmEncodedChunk } from "../../src/editor/webmMuxer.ts";

/** Lector EBML minimalista para verificar SeekHead, Void, Info, Tracks, Clusters y Cues byte a byte. */
function readEbmlVint(buf: Uint8Array, offset: number, stripMarker: boolean): { value: number; length: number } {
  const first = buf[offset]!;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  let value = stripMarker ? first & ~mask : first;
  for (let i = 1; i < length; i += 1) {
    value = value * 256 + buf[offset + i]!;
  }
  return { value, length };
}

/** Lee los elementos EBML hijos directos dentro de `[start, end)`. */
function readEbmlChildren(buf: Uint8Array, start: number, end: number) {
  const elements: Array<{ id: number; start: number; dataStart: number; end: number }> = [];
  let pos = start;
  while (pos < end) {
    const idToken = readEbmlVint(buf, pos, false);
    const sizeToken = readEbmlVint(buf, pos + idToken.length, true);
    const dataStart = pos + idToken.length + sizeToken.length;
    const elemEnd = dataStart + sizeToken.value;
    elements.push({ id: idToken.value, start: pos, dataStart, end: elemEnd });
    pos = elemEnd;
  }
  return elements;
}

/** Decodifica un entero sin signo big-endian de un elemento EBML. */
function readUint(buf: Uint8Array, start: number, end: number): number {
  let value = 0;
  for (let i = start; i < end; i += 1) value = value * 256 + buf[i]!;
  return value;
}

test("Fase 15.1 Lote 2 · buildWebm emite SeekHead y tabla Cues con posiciones exactas al byte de cada Cluster", () => {
  // 5 segundos de video con keyframe cada 2 s (0 s, 2 s, 4 s) + audio Opus intercalado.
  const videoChunks: WebmEncodedChunk[] = Array.from({ length: 50 }, (_, i) => ({
    data: new Uint8Array([0x10, 0x20, i & 0xff, 0x99]),
    timestampUs: i * 100_000,
    isKeyFrame: i % 20 === 0,
  }));
  const audioChunks = Array.from({ length: 50 }, (_, i) => ({
    data: new Uint8Array([0xfc, 0x01, i & 0xff]),
    timestampUs: i * 100_000,
    durationUs: 100_000,
  }));

  const webm = buildWebm(videoChunks, {
    width: 720,
    height: 720,
    codec: "V_VP9",
    durationMs: 5000,
    audioTrack: {
      codec: "opus",
      sampleRate: 48000,
      channels: 2,
      preSkip: 312,
      chunks: audioChunks,
    },
  });

  // Raíz: [EBML (0x1A45DFA3), Segment (0x18538067)].
  const root = readEbmlChildren(webm, 0, webm.length);
  assert.equal(root.length, 2);
  assert.equal(root[0]!.id, 0x1a45dfa3);
  assert.equal(root[1]!.id, 0x18538067);

  const segment = root[1]!;
  const segChildren = readEbmlChildren(webm, segment.dataStart, segment.end);
  const seekHead = segChildren.find((e) => e.id === 0x114d9b74);
  const info = segChildren.find((e) => e.id === 0x1549a966);
  const tracks = segChildren.find((e) => e.id === 0x1654ae6b);
  const clusters = segChildren.filter((e) => e.id === 0x1f43b675);
  const cues = segChildren.find((e) => e.id === 0x1c53bb6b);

  assert.ok(seekHead, "Debe incluir SeekHead al inicio del Segment");
  assert.ok(info && tracks && cues, "Debe incluir Info, Tracks y Cues");
  assert.equal(clusters.length, 3, "Deben abrirse 3 Clusters (en 0 s, 2 s y 4 s)");

  // 1. Verifica que cada entrada de SeekHead apunte exactamente al byte relativo de Info, Tracks y Cues.
  const seekEntries = readEbmlChildren(webm, seekHead.dataStart, seekHead.end).filter((e) => e.id === 0x4dbb);
  assert.equal(seekEntries.length, 3);
  const seekMap = new Map<number, number>();
  for (const entry of seekEntries) {
    const fields = readEbmlChildren(webm, entry.dataStart, entry.end);
    const seekId = fields.find((f) => f.id === 0x53ab)!;
    const seekPos = fields.find((f) => f.id === 0x53ac)!;
    seekMap.set(readUint(webm, seekId.dataStart, seekId.end), readUint(webm, seekPos.dataStart, seekPos.end));
  }
  assert.equal(seekMap.get(0x1549a966), info.start - segment.dataStart);
  assert.equal(seekMap.get(0x1654ae6b), tracks.start - segment.dataStart);
  assert.equal(seekMap.get(0x1c53bb6b), cues.start - segment.dataStart);

  // 2. Verifica que cada CuePoint en Cues apunte al byte exacto y al Timecode exacto de cada Cluster.
  const cuePoints = readEbmlChildren(webm, cues.dataStart, cues.end).filter((e) => e.id === 0xbb);
  assert.equal(cuePoints.length, 3);
  const expectedTimes = [0, 2000, 4000];
  for (let i = 0; i < cuePoints.length; i += 1) {
    const pointFields = readEbmlChildren(webm, cuePoints[i]!.dataStart, cuePoints[i]!.end);
    const cueTime = pointFields.find((f) => f.id === 0xb3)!;
    const trackPos = pointFields.find((f) => f.id === 0xb7)!;
    const tpFields = readEbmlChildren(webm, trackPos.dataStart, trackPos.end);
    const cueTrack = tpFields.find((f) => f.id === 0xf7)!;
    const cueClusterPos = tpFields.find((f) => f.id === 0xf1)!;

    const timeVal = readUint(webm, cueTime.dataStart, cueTime.end);
    const trackVal = readUint(webm, cueTrack.dataStart, cueTrack.end);
    const posVal = readUint(webm, cueClusterPos.dataStart, cueClusterPos.end);

    assert.equal(timeVal, expectedTimes[i]);
    assert.equal(trackVal, 1);
    assert.equal(posVal, clusters[i]!.start - segment.dataStart);

    // Comprueba que el elemento Cluster en esa posición exacta tiene el mismo Timecode (0xE7).
    const clusterFields = readEbmlChildren(webm, clusters[i]!.dataStart, clusters[i]!.end);
    const tcField = clusterFields.find((f) => f.id === 0xe7)!;
    assert.equal(readUint(webm, tcField.dataStart, tcField.end), timeVal);
  }
});
