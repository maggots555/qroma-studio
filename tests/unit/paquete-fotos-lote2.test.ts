import assert from "node:assert/strict";
import { test } from "node:test";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { acceptsPhotoFramePaper, defaultColorForPhotoFrame, photoFramePaperColor } from "../../src/editor/photoFramePaper.ts";
import { decorativeFramePalette, frameColorLuminance } from "../../src/editor/photoFrameTint.ts";
import { photoSeriesToneWarnings } from "../../src/editor/photoSeriesTone.ts";
import { photoCanvasFilter, photoFilterLabels, photoFilters } from "../../src/editor/photoStyle.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";

test("decorativeFramePalette adapta degradado y contrastes al color personalizado del marco", () => {
  const defaultPolaroid = decorativeFramePalette("photoPolaroid");
  assert.equal(defaultPolaroid.isDark, false);
  assert.equal(defaultPolaroid.start, "#fcfaf5");

  const defaultFilm = decorativeFramePalette("photoFilm");
  assert.equal(defaultFilm.isDark, true);
  assert.equal(defaultFilm.mid, "#141418");

  const blushPolaroid = decorativeFramePalette("photoPolaroid", "#f7e6e4");
  assert.equal(blushPolaroid.isDark, false);
  assert.equal(blushPolaroid.mid, "#f7e6e4");
  assert.notEqual(blushPolaroid.start, blushPolaroid.end);
  assert.ok(frameColorLuminance(blushPolaroid.start) > frameColorLuminance(blushPolaroid.end));

  const sepiaFilm = decorativeFramePalette("photoFilm", "#3b2a22");
  assert.equal(sepiaFilm.isDark, true);
  assert.equal(sepiaFilm.mid, "#3b2a22");
  assert.match(sepiaFilm.filmGuide, /244, 185, 88/);
});

test("photoPolaroid y photoFilm aceptan design.trackColor mientras plain sigue rechazándolo", () => {
  assert.equal(defaultColorForPhotoFrame("photoPolaroid"), "#f7f3ea");
  assert.equal(defaultColorForPhotoFrame("photoFilm"), "#18181d");
  assert.equal(defaultColorForPhotoFrame("photoArch"), "#f6f1e7");

  const polaroid = layer("photo", "Polaroid blush", {
    style: "photoPolaroid",
    assetId: "foto",
    design: { trackColor: "#f7e6e4" },
  });
  const film = layer("photo", "Película sepia", {
    style: "photoFilm",
    assetId: "foto",
    design: { trackColor: "#3b2a22" },
  });
  const doc = blank("Marcos tintados", 1080, 1350);
  doc.layers.push(polaroid, film);

  assert.equal(acceptsPhotoFramePaper(polaroid), true);
  assert.equal(acceptsPhotoFramePaper(film), true);
  assert.equal(photoFramePaperColor(polaroid), "#f7e6e4");
  assert.equal(photoFramePaperColor(film), "#3b2a22");
  assert.equal(documentSchema.safeParse(doc).success, true);
});

test("presets fotográficos unificadores escalan con filterIntensity y aceptan alias en español", () => {
  for (const preset of ["warmFilm", "pastelInstant", "editorialMatte"] as const) {
    assert.ok(photoFilters.includes(preset));
    assert.ok(photoFilterLabels[preset].length > 0);
    const full = photoCanvasFilter(false, preset, { filterIntensity: 1 });
    const zero = photoCanvasFilter(false, preset, { filterIntensity: 0 });
    assert.ok(full.length > 0, `${preset} debe producir filtro CSS`);
    assert.equal(zero, "", `${preset} con intensidad 0 debe quedar neutro`);
  }

  const normalized = normalizeRecipe({
    name: "Prueba alias",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      { op: "add", kind: "photo", name: "Foto1", set: { assetId: "a", photoFilter: "pelicula calida" } },
      { op: "add", kind: "photo", name: "Foto2", set: { assetId: "b", photoFilter: "instantanea" } },
      { op: "add", kind: "photo", name: "Foto3", set: { assetId: "c", photoFilter: "mate editorial" } },
    ],
  }) as { changes: Array<{ set: { design: { photoFilter: string } } }> };

  assert.equal(normalized.changes[0].set.design.photoFilter, "warmFilm");
  assert.equal(normalized.changes[1].set.design.photoFilter, "pastelInstant");
  assert.equal(normalized.changes[2].set.design.photoFilter, "editorialMatte");
});

test("photoSeriesToneWarnings detecta fotos atípicas sin molestar láminas oscuras ni con filtro", () => {
  const lightSlide = (name: string, colors: string[], filter?: "warmFilm") => {
    const doc = blank(name, 1080, 1350, "#faf4eb");
    const photo = layer("photo", `Foto_${name}`, {
      assetId: name,
      ...(filter ? { design: { photoFilter: filter } } : {}),
    });
    doc.layers.push(photo);
    return {
      doc,
      layers: [{ index: 1, name: photo.name, kind: "photo", photo: { dominantColors: colors } }],
    };
  };
  const darkSlide = (name: string, colors: string[]) => {
    const doc = blank(name, 1080, 1350, "#1f1b2e");
    const photo = layer("photo", `Foto_${name}`, { assetId: name });
    doc.layers.push(photo);
    return {
      doc,
      layers: [{ index: 1, name: photo.name, kind: "photo", photo: { dominantColors: colors } }],
    };
  };

  const warnings = photoSeriesToneWarnings([
    { index: 1, ...lightSlide("1", ["#e8dfd6", "#d8ccc0"]) },
    { index: 2, ...lightSlide("2", ["#dfd4ca", "#cfc2b6"]) },
    { index: 3, ...lightSlide("3", ["#e4dbd2", "#d6cabd"]) },
    { index: 4, ...lightSlide("4", ["#26201c", "#1c1816"]) }, // atípica oscura en lámina clara sin filtro
    { index: 5, ...lightSlide("5", ["#26201c", "#1c1816"], "warmFilm") }, // ya tiene filtro: no avisa
    { index: 6, ...darkSlide("6", ["#1e1512", "#2f1e18"]) }, // lámina nocturna intencional: no avisa
  ]);

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "PHOTO_TONE_OUTLIER");
  assert.equal(warnings[0].slideIndex, 4);
  assert.equal(warnings[0].direction, "darker");
  assert.equal(isInfoWarning(warnings[0]), true);

  // Un álbum real de celular con variación natural moderada (sin extremos) no debe disparar ruido.
  const naturalWarnings = photoSeriesToneWarnings([
    { index: 1, ...lightSlide("1", ["#bc91be", "#634161", "#74814e", "#f0eaed"]) },
    { index: 2, ...lightSlide("2", ["#bfaea3", "#365493", "#6e2f3c", "#dedace"]) },
    { index: 3, ...lightSlide("3", ["#dbdad1", "#272323", "#e2263b", "#887467"]) },
    { index: 4, ...lightSlide("4", ["#c38c6e", "#1d1919", "#474748", "#b23337"]) },
  ]);
  assert.equal(naturalWarnings.length, 0);
});
