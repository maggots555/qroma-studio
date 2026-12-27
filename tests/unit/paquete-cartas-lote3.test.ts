import assert from "node:assert/strict";
import { test } from "node:test";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { blank, layer } from "../../src/editor/model.ts";
import { photoSeriesToneWarnings } from "../../src/editor/photoSeriesTone.ts";
import { seriesArtDirectionWarnings, seriesLayoutRhythmWarnings } from "../../src/editor/seriesLayoutRhythm.ts";

function makeSlide(
  index: number,
  bg: string,
  photoStyle: Parameters<typeof layer>[2] extends infer T ? T extends { style?: infer S } ? S : never : never,
  x: number,
  width: number,
  dominantColors: string[],
  photoFilter?: "warmFilm" | "pastelInstant" | "editorialMatte",
) {
  const doc = blank(`Slide ${index}`, 1080, 1350);
  doc.layers[0].color = bg;
  const foto = layer("photo", `Foto${index}`, {
    style: photoStyle,
    x,
    y: 260,
    width,
    height: 640,
    ...(photoFilter ? { design: { photoFilter } } : {}),
  });
  doc.layers.push(foto);
  return {
    index,
    doc,
    layers: [{
      index: 1,
      name: foto.name,
      kind: "photo",
      bounds: { x, y: 260, width, height: 640 },
      photo: { dominantColors },
    }],
  };
}

test("photoSeriesToneWarnings detecta desviación de calidez y saturación y recomienda el filtro adecuado", () => {
  // Tres fotos cálidas + una azulada/fría -> sugiere warmFilm.
  const coolSeries = [
    makeSlide(1, "#faf4eb", "photoPolaroid", 240, 600, ["#d8c2b0", "#b88d73"]),
    makeSlide(2, "#faf4eb", "photoArch", 100, 520, ["#dfc7b3", "#c49474"]),
    makeSlide(3, "#faf4eb", "photoOval", 300, 480, ["#d4bca9", "#b08669"]),
    makeSlide(4, "#faf4eb", "photoRounded", 240, 600, ["#8ea4c9", "#6985b8"]),
  ];
  const coolWarns = photoSeriesToneWarnings(coolSeries);
  assert.equal(coolWarns.length, 1);
  assert.equal(coolWarns[0].slideIndex, 4);
  assert.equal(coolWarns[0].dimension, "warmth");
  assert.equal(coolWarns[0].direction, "cooler");
  assert.equal(coolWarns[0].recommendedFilter, "warmFilm");

  // Con photoFilter aplicado en la lámina 4, ya no advierte.
  coolSeries[3] = makeSlide(4, "#faf4eb", "photoRounded", 240, 600, ["#8ea4c9", "#6985b8"], "warmFilm");
  assert.equal(photoSeriesToneWarnings(coolSeries).length, 0);

  // Tres fotos suaves + una hiper-saturada -> sugiere editorialMatte.
  const vividSeries = [
    makeSlide(1, "#faf4eb", "photoPolaroid", 240, 600, ["#c9bfb8", "#a89d96"]),
    makeSlide(2, "#faf4eb", "photoArch", 100, 520, ["#d2c7be", "#9e938c"]),
    makeSlide(3, "#faf4eb", "photoOval", 300, 480, ["#bfb4ad", "#a39891"]),
    makeSlide(4, "#faf4eb", "photoRounded", 240, 600, ["#39b54a", "#2ecc71"]),
  ];
  const vividWarns = photoSeriesToneWarnings(vividSeries);
  assert.equal(vividWarns.length, 1);
  assert.equal(vividWarns[0].dimension, "saturation");
  assert.equal(vividWarns[0].direction, "vivid");
  assert.equal(vividWarns[0].recommendedFilter, "editorialMatte");
});

test("seriesLayoutRhythmWarnings avisa rachas de 3+ marcos iguales en el mismo lado sin falsos positivos", () => {
  const repetitive = [
    makeSlide(1, "#faf4eb", "photoPolaroid", 240, 600, ["#d8c2b0"]),
    makeSlide(2, "#faf4eb", "photoPolaroid", 250, 580, ["#d8c2b0"]),
    makeSlide(3, "#faf4eb", "photoPolaroid", 230, 620, ["#d8c2b0"]),
    makeSlide(4, "#faf4eb", "photoArch", 100, 520, ["#d8c2b0"]),
  ];
  const warns = seriesLayoutRhythmWarnings(repetitive);
  assert.equal(warns.length, 1);
  assert.equal(warns[0].code, "SERIES_LAYOUT_REPEAT");
  assert.equal(warns[0].severity, "info");
  assert.deepEqual(warns[0].slides, [1, 2, 3]);
  assert.equal(warns[0].style, "photoPolaroid");
  assert.equal(warns[0].slot, "center");
  assert.equal(isInfoWarning(warns[0]), true);

  // Alternar estilos o posiciones evita el aviso.
  const varied = [
    makeSlide(1, "#faf4eb", "photoPolaroid", 80, 480, ["#d8c2b0"]),
    makeSlide(2, "#faf4eb", "photoPolaroid", 300, 480, ["#d8c2b0"]),
    makeSlide(3, "#faf4eb", "photoPolaroid", 520, 480, ["#d8c2b0"]),
    makeSlide(4, "#faf4eb", "photoArch", 240, 600, ["#d8c2b0"]),
  ];
  assert.equal(seriesLayoutRhythmWarnings(varied).length, 0);
  assert.equal(seriesArtDirectionWarnings(varied).length, 0);
});
