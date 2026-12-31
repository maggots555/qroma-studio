import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import {
  applyDarkOutlineCardNote,
  darkOutlineStickerNote,
  hasDarkSilhouetteOutline,
} from "../../src/editor/cutoutDarkOutline";
import {
  clampMotionHoldSeconds,
  documentMotionSchema,
  mergeSeriesSlideMotion,
  motionHoldLimits,
  motionHoldPresets,
  recipeDocumentMotionSchema,
} from "../../src/editor/documentMotion";
import { motionTiming, summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { applyChoreographChange, normalizeChoreographChange } from "../../src/editor/motionChoreography";
import { isFrameChromeLayer } from "../../src/editor/motionChoreographyRoles";
import { estimateSlideReadingPace, finalizeRecipeDocumentMotion } from "../../src/editor/motionReadingPace";
import { motionWarnings } from "../../src/editor/motionWarnings";
import { formatAggregatedChangeErrors, formatSeriesSlideError } from "../../src/editor/recipeErrorContext";
import { foldDocumentMotion } from "../../src/editor/recipeMotionFields";
import { expandSeriesRecipe, seriesSharedLayerNames } from "../../src/editor/seriesComposition";
import { formatMissingStyleWordError, suggestClosestTextSpans } from "../../src/editor/wordMatchSuggestions";
import { resolveStyleWordIndices } from "../../src/editor/wordStyles";

/**
 * Suite unitaria determinista de la Fase 11:
 * valida los 5 lotes derivados de la experiencia real de producción en Qroma.
 */

test("Fase 11 Lote 1: slides[i].motion se mezcla parcialmente sobre motion raíz sin perder speed/feel ni conflictuar holdSeconds/autoHold", () => {
  // 1) Combinación directa del helper puro `mergeSeriesSlideMotion`.
  assert.deepEqual(
    mergeSeriesSlideMotion(
      { speed: 0.72, feel: "suave", autoHold: true },
      { ambientBackground: "flow" },
    ),
    { speed: 0.72, feel: "suave", autoHold: true, ambientBackground: "flow" },
  );
  // Si la lámina fija `holdSeconds` manual, descarta `autoHold` heredado.
  assert.deepEqual(
    mergeSeriesSlideMotion(
      { speed: 0.72, feel: "suave", autoHold: true },
      { holdSeconds: 5 },
    ),
    { speed: 0.72, feel: "suave", holdSeconds: 5 },
  );
  // Si la lámina activa `autoHold: true`, descarta `holdSeconds` fijo heredado.
  assert.deepEqual(
    mergeSeriesSlideMotion(
      { speed: 0.8, feel: "agil", holdSeconds: 4.5 },
      { autoHold: true },
    ),
    { speed: 0.8, feel: "agil", autoHold: true },
  );
  // `null` en lámina restablece explícitamente sin heredar la serie.
  assert.equal(mergeSeriesSlideMotion({ speed: 0.72, feel: "suave" }, null), null);
  // `undefined` en lámina hereda íntegro el de la serie.
  assert.deepEqual(
    mergeSeriesSlideMotion({ speed: 0.72 }, undefined),
    { speed: 0.72 },
  );

  // 2) Integración real en `expandSeriesRecipe` con alias, tokens y `null`.
  const expanded = expandSeriesRecipe({
    name: "Serie F11 Merge Motion",
    base: { type: "blank", width: 1080, height: 1350 },
    tokens: { fondoPortada: "flow", ritmoBase: 0.72 },
    motion: { velocidad: "$ritmoBase", caracter: "suave", autoHold: true },
    slides: [
      // Hereda speed/feel/autoHold y solo añade fondo vivo mediante token.
      { name: "Portada", motion: { fondoVivo: "$fondoPortada" }, changes: [] },
      // Sobrescribe solo holdSeconds manual: conserva speed/feel y quita autoHold.
      { name: "Fija", motion: { pausa: "5s" }, changes: [] },
      // Restablece completamente con null.
      { name: "Limpia", motion: null, changes: [] },
      // Sin motion propio: hereda todo.
      { name: "Heredada", changes: [] },
    ],
  });

  assert.deepEqual(expanded[0].recipe.motion, {
    speed: 0.72,
    feel: "suave",
    autoHold: true,
    ambientBackground: "flow",
  });
  assert.deepEqual(expanded[1].recipe.motion, {
    speed: 0.72,
    feel: "suave",
    holdSeconds: 5,
  });
  assert.equal(expanded[2].recipe.motion, null);
  assert.deepEqual(expanded[3].recipe.motion, {
    speed: 0.72,
    feel: "suave",
    autoHold: true,
  });

  // 3) Serie con holdSeconds fijo + lámina con `holdSeconds: "auto"` sí recalcula la pausa al finalizar.
  const autoOverride = expandSeriesRecipe({
    name: "Serie F11 Auto Override",
    base: { type: "blank", width: 1080, height: 1350 },
    motion: { speed: 0.75, holdSeconds: 2.0, feel: "suave" },
    slides: [
      { name: "Manual", changes: [] },
      { name: "Auto", motion: { holdSeconds: "auto", ambientBackground: "drift" }, changes: [] },
    ],
  });
  assert.deepEqual(autoOverride[0].recipe.motion, { speed: 0.75, holdSeconds: 2, feel: "suave" });
  assert.deepEqual(autoOverride[1].recipe.motion, { speed: 0.75, feel: "suave", autoHold: true, ambientBackground: "drift" });

  const doc = blank("Slide densa", 1080, 1350);
  doc.layers.push(
    layer("text", "Bloque", {
      text: Array.from({ length: 60 }, (_, i) => `dato${i}`).join(" "),
      fontSize: 28,
      x: 80,
      y: 120,
      width: 900,
      height: 400,
    }),
  );
  finalizeRecipeDocumentMotion(doc, autoOverride[1].recipe.motion as Parameters<typeof finalizeRecipeDocumentMotion>[1]);
  assert.equal(doc.motion?.speed, 0.75);
  assert.equal(doc.motion?.ambientBackground, "drift");
  assert.ok((doc.motion?.holdSeconds ?? 0) >= 3.5, "Debe calcular pausa automática al sobrescribir con autoHold");

  // 4) Un campo desconocido dentro de `slides[i].motion` sigue fallando con contexto de la lámina.
  assert.throws(
    () =>
      expandSeriesRecipe({
        name: "Serie F11 Invalida",
        base: { type: "blank", width: 1080, height: 1350 },
        motion: { speed: 0.8 },
        slides: [
          { name: "Ok", changes: [] },
          { name: "Rota", motion: { campoInventado: 123 }, changes: [] },
        ],
      }),
    /Lámina 2 \(«Rota»\)/,
  );
});

test("Fase 11 Lote 2: holdSeconds admite hasta 12 s y holdPace pausado amplía lectura en recetas, choreograph y contrato v1", () => {
  // 1) Contrato v1 acepta pausas hasta 20 s y rechaza > 20 s; Gemini JSON Schema sigue sin números en enum.
  assert.equal(motionHoldLimits.max, 20);
  assert.equal(clampMotionHoldSeconds(16), 16);
  assert.equal(clampMotionHoldSeconds(20), 20);
  assert.equal(clampMotionHoldSeconds(25), 20);
  assert.equal(documentMotionSchema.safeParse({ holdSeconds: 16 }).success, true);
  assert.equal(documentMotionSchema.safeParse({ holdSeconds: 20 }).success, true);
  assert.equal(documentMotionSchema.safeParse({ holdSeconds: 20.1 }).success, false);
  const geminiJson = JSON.stringify(z.toJSONSchema(recipeDocumentMotionSchema));
  assert.equal(/"enum":\[[^\]]*\d/.test(geminiJson), false, "Nunca debe haber números dentro de enum para Gemini");

  // 2) Modo `pausado` entrega ~50 % más margen de lectura hasta 12 s en láminas educativas densas.
  const wordsOf = (n: number) => Array.from({ length: n }, (_, i) => `termino${i}`).join(" ");
  const dense = blank("Educativa densa", 1080, 1350);
  dense.layers.push(
    layer("text", "Bloque", { text: wordsOf(90), fontSize: 26, x: 80, y: 120, width: 900, height: 380 }),
    layer("graphic", "Tabla", { style: "table", x: 80, y: 540, width: 900, height: 360 }),
  );
  const normalPace = estimateSlideReadingPace(dense, "normal").recommendedHoldSeconds;
  const relaxedPace = estimateSlideReadingPace(dense, "pausado").recommendedHoldSeconds;
  assert.ok(normalPace >= 6.0 && normalPace <= 7.5, `Normal denso inesperado: ${normalPace}`);
  assert.ok(relaxedPace >= 9.0 && relaxedPace <= 12.0, `Pausado denso inesperado: ${relaxedPace}`);
  assert.ok(relaxedPace > normalPace + 2.0);

  // 3) Alias `holdSeconds: "pausado"` / `"educativo"` se normaliza a `autoHold: true` + `holdPace: "pausado"`.
  const rawRecipe: Record<string, unknown> = { motion: { feel: "suave", holdSeconds: "pausado" } };
  foldDocumentMotion(rawRecipe);
  assert.deepEqual(rawRecipe.motion, { feel: "suave", autoHold: true, holdPace: "pausado" });

  // 4) Al finalizar la receta, guarda solo el número limpio `holdSeconds` en doc.motion (sin autoHold ni holdPace).
  const docFinal = structuredClone(dense);
  finalizeRecipeDocumentMotion(docFinal, { feel: "suave", holdPace: "pausado" });
  assert.equal(docFinal.motion?.holdSeconds, relaxedPace);
  assert.equal("holdPace" in (docFinal.motion ?? {}), false);
  assert.equal("autoHold" in (docFinal.motion ?? {}), false);
  assert.doesNotThrow(() => documentSchema.parse(docFinal));

  // 5) `choreograph` con `holdPace: "pausado"` (o alias `ritmoLectura: "educativo"`) aplica pausa tranquila.
  const rawChoreo: Record<string, unknown> = { op: "choreograph", preset: "editorial", ritmoLectura: "educativo" };
  normalizeChoreographChange(rawChoreo);
  assert.equal(rawChoreo.holdPace, "pausado");
  const docChoreo = structuredClone(dense);
  applyChoreographChange(docChoreo, { preset: "editorial", holdPace: "pausado" }, (ref) => {
    const found = docChoreo.layers.find((l) => l.name === ref);
    if (!found) throw Error("No encontrada");
    return found;
  });
  assert.equal(docChoreo.motion?.holdSeconds, relaxedPace);

  // 6) Merge en serie respeta `holdPace` heredado y lo limpia cuando una lámina fija `holdSeconds` manual.
  assert.deepEqual(
    mergeSeriesSlideMotion({ speed: 0.7, holdPace: "pausado" }, { holdSeconds: 8.5 }),
    { speed: 0.7, holdSeconds: 8.5 },
  );
  assert.deepEqual(
    mergeSeriesSlideMotion({ speed: 0.7, holdSeconds: 4 }, { holdPace: "pausado" }),
    { speed: 0.7, holdPace: "pausado" },
  );
});

test("Fase 11 Lote 3: MOTION_NO_STAGGER ignora marco editorial y capas shared sin perder detección en contenido real", () => {
  const doc = blank("Carrusel con marco", 1080, 1350);
  // 5 elementos típicos de marco común (shared) entrando juntos en paso 0:
  const progressBar = layer("graphic", "Barra Progreso", {
    style: "progressBar", x: 72, y: 54, width: 936, height: 10, motion: { entrance: "fade", step: 0 },
  });
  const headerLeft = layer("text", "Encabezado Serie", {
    text: "ECONOMÍA EN DATOS · 2026", fontSize: 18, x: 72, y: 84, width: 520, height: 30, motion: { entrance: "fade", step: 0 },
  });
  const counter = layer("text", "Contador Lamina", {
    text: "01 / 07", fontSize: 20, x: 820, y: 82, width: 188, height: 32, motion: { entrance: "fade", step: 0 },
  });
  const footerRule = layer("graphic", "Linea Pie", {
    style: "ruleLine", x: 72, y: 1246, width: 936, height: 8, motion: { entrance: "fade", step: 0 },
  });
  const footerLeft = layer("text", "Pie Izquierdo", {
    text: "LA MALDICIÓN DE LOS RECURSOS", fontSize: 16, x: 72, y: 1270, width: 540, height: 28, motion: { entrance: "fade", step: 0 },
  });
  // Contenido real bien escalonado (pasos 1 y 2):
  const title = layer("text", "Titular", {
    text: "Paradoja de la abundancia", fontSize: 64, x: 72, y: 240, width: 936, height: 160, motion: { entrance: "fadeUp", step: 1 },
  });
  const card = layer("graphic", "Tarjeta", {
    style: "plain", x: 72, y: 460, width: 936, height: 320, motion: { entrance: "fadeUp", step: 2 },
  });

  // 1) Sin siquiera pasar `sharedLayerNames`, el clasificador de marco editorial reconoce los 5 elementos de marco.
  assert.equal(isFrameChromeLayer(progressBar, 1080, 1350), true);
  assert.equal(isFrameChromeLayer(headerLeft, 1080, 1350), true);
  assert.equal(isFrameChromeLayer(counter, 1080, 1350), true);
  assert.equal(isFrameChromeLayer(footerRule, 1080, 1350), true);
  assert.equal(isFrameChromeLayer(footerLeft, 1080, 1350), true);
  assert.equal(isFrameChromeLayer(title, 1080, 1350), false);
  assert.equal(isFrameChromeLayer(card, 1080, 1350), false);

  const framedDoc = {
    ...doc,
    layers: [...doc.layers, progressBar, headerLeft, counter, footerRule, footerLeft, title, card],
  };
  assert.equal(
    motionWarnings(framedDoc).some((w) => w.code === "MOTION_NO_STAGGER"),
    false,
    "El marco editorial en paso 0 no debe disparar MOTION_NO_STAGGER",
  );

  // 2) Incluso si `shared` incluye 3 badges o logos de marca comunes en paso 0, pasar `sharedLayerNames` los excluye.
  const sharedSeries = {
    name: "Serie Shared",
    base: { type: "blank", width: 1080, height: 1350 },
    shared: [
      { op: "add", kind: "badge", name: "Marca Shared 1", set: { text: "MARCA", x: 72, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } } },
      { op: "add", kind: "badge", name: "Marca Shared 2", set: { text: "EDICIÓN", x: 300, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } } },
      { op: "add", kind: "badge", name: "Marca Shared 3", set: { text: "2026", x: 528, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } } },
    ],
    slides: [{ name: "S1", changes: [] }, { name: "S2", changes: [] }],
  };
  const sharedNames = seriesSharedLayerNames(sharedSeries);
  const sharedBadgesDoc = {
    ...doc,
    layers: [
      ...doc.layers,
      layer("badge", "Marca Shared 1", { text: "MARCA", x: 72, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } }),
      layer("badge", "Marca Shared 2", { text: "EDICIÓN", x: 300, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } }),
      layer("badge", "Marca Shared 3", { text: "2026", x: 528, y: 200, width: 200, height: 50, motion: { entrance: "fade", step: 0 } }),
    ],
  };
  assert.equal(
    motionWarnings(sharedBadgesDoc, { sharedLayerNames: sharedNames }).some((w) => w.code === "MOTION_NO_STAGGER"),
    false,
  );

  // 3) Pero si 3 capas reales de contenido entran a la vez en paso 0, SÍ debe seguir avisando `MOTION_NO_STAGGER`.
  const crowdedContentDoc = {
    ...doc,
    layers: [
      ...doc.layers,
      progressBar,
      layer("text", "Titular", { text: "Título", fontSize: 60, x: 72, y: 220, width: 900, height: 100, motion: { entrance: "fadeUp", step: 0 } }),
      layer("graphic", "Tarjeta A", { style: "plain", x: 72, y: 400, width: 420, height: 240, motion: { entrance: "fadeUp", step: 0 } }),
      layer("graphic", "Tarjeta B", { style: "plain", x: 540, y: 400, width: 420, height: 240, motion: { entrance: "fadeUp", step: 0 } }),
    ],
  };
  const stagger = motionWarnings(crowdedContentDoc).find((w) => w.code === "MOTION_NO_STAGGER");
  assert.ok(stagger, "3 capas de contenido en paso 0 deben disparar MOTION_NO_STAGGER");
  assert.equal(stagger.count, 3);
});

test("Fase 11 Lote 4: style-word sugiere texto cercano y acumula múltiples errores en una misma lámina y serie", () => {
  // 1) Caso real: "el reto" dentro de "Arabia Saudita evitó el caos, pero no escapa del reto" → sugiere "del reto".
  const textArabia = "Arabia Saudita evitó el caos,\npero no escapa del reto";
  assert.deepEqual(suggestClosestTextSpans(textArabia, "el reto").slice(0, 1), ["del reto"]);
  assert.throws(
    () => resolveStyleWordIndices(textArabia, { match: "el reto" }),
    /No se encontró «el reto».*¿Quisiste decir «del reto»\?/,
  );

  // 2) Diferencia solo por acento ("petroleo" → "petróleo") o falta de ortografía leve.
  const textAcento = "El petróleo y la economía global en 2026";
  assert.throws(
    () => resolveStyleWordIndices(textAcento, { match: "petroleo" }),
    /¿Quisiste decir «petróleo»\?/,
  );
  assert.throws(
    () => resolveStyleWordIndices(textAcento, { match: "economía globl" }),
    /¿Quisiste decir «economía global»\?/,
  );

  // 3) Si no hay ninguna frase parecida en un texto corto, muestra el texto disponible para corregir rápido.
  const shortMissing = formatMissingStyleWordError("Hola mundo editorial", "dinosaurio");
  assert.match(shortMissing, /No se encontró «dinosaurio»/);
  assert.match(shortMissing, /Texto disponible: «Hola mundo editorial»/);

  // 4) `formatAggregatedChangeErrors` y `formatSeriesSlideError` conservan índices locales de `shared` vs lámina en errores acumulados.
  const aggregated = formatAggregatedChangeErrors([
    "Cambio 8 (style-word · capa «Titulo»): No se encontró «el reto» en el texto de la capa. ¿Quisiste decir «del reto»?",
    "Cambio 11 (style-word · capa «Subtitulo»): No se encontró «petroleo» en el texto de la capa. ¿Quisiste decir «petróleo»?",
  ]);
  assert.match(aggregated, /Se encontraron 2 errores en los cambios:/);

  const slideFormatted = formatSeriesSlideError(4, "04-matiz-arabia", Error(aggregated), 6);
  assert.match(slideFormatted, /Lámina 4 \(«04-matiz-arabia»\)/);
  assert.match(slideFormatted, /Cambio 2 de la lámina \(paso 8 en total, style-word · capa «Titulo»\)/);
  assert.match(slideFormatted, /Cambio 5 de la lámina \(paso 11 en total, style-word · capa «Subtitulo»\)/);
});

test("Fase 11 Lote 5: cutoutDarkOutline detecta contorno oscuro en recortes transparentes y agrega tip de photoStickerWidth", () => {
  /** Crea una muestra RGBA sintética con fondo transparente y un círculo con borde y relleno configurables. */
  const makeCutoutSample = (
    outlineRgb: [number, number, number],
    fillRgb: [number, number, number],
  ) => {
    const width = 48;
    const height = 48;
    const data = new Uint8ClampedArray(width * height * 4);
    const cx = 24;
    const cy = 24;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > 14) continue; // Exterior transparente
        const idx = (y * width + x) * 4;
        const [r, g, b] = dist >= 10.5 ? outlineRgb : fillRgb;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    return { data, width, height };
  };

  // 1) Recorte estilo garabato (contorno negro #010101 + relleno crema #f9f0e2): marca `darkOutline: true` y añade tip.
  const doodleSample = makeCutoutSample([1, 1, 1], [249, 240, 226]);
  assert.equal(hasDarkSilhouetteOutline(doodleSample), true);
  const doodleCard = applyDarkOutlineCardNote("transparent", "El fondo ya es transparente.", doodleSample);
  assert.equal(doodleCard.darkOutline, true);
  assert.ok(doodleCard.note.includes("photoStickerWidth"));
  assert.ok(doodleCard.note.includes(darkOutlineStickerNote));

  // 2) Recorte transparente claro (contorno blanco + relleno pastel): NO marca `darkOutline`.
  const lightSample = makeCutoutSample([248, 248, 248], [220, 235, 250]);
  assert.equal(hasDarkSilhouetteOutline(lightSample), false);
  const lightCard = applyDarkOutlineCardNote("transparent", "El fondo ya es transparente.", lightSample);
  assert.equal(lightCard.darkOutline, undefined);
  assert.equal(lightCard.note.includes("photoStickerWidth"), false);

  // 3) Foto opaca de fondo oscuro: NO dispara `darkOutline` aunque tenga píxeles oscuros.
  const opaqueDarkData = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i += 1) {
    opaqueDarkData[i * 4] = 10;
    opaqueDarkData[i * 4 + 1] = 12;
    opaqueDarkData[i * 4 + 2] = 16;
    opaqueDarkData[i * 4 + 3] = 255;
  }
  const darkPhotoCard = applyDarkOutlineCardNote("dark", "Fondo oscuro.", { data: opaqueDarkData, width: 32, height: 32 });
  assert.equal(darkPhotoCard.darkOutline, undefined);
});

test("Fase 11.1: presets holgados (12/16/20 s), techo de 30 s por lámina y holdPace presentacion", () => {
  // 1) Presets rápidos y techo de clip de 30 s para que 20 s de pausa + entradas/salidas nunca se recorten.
  assert.deepEqual([...motionHoldPresets], [12, 16, 20]);
  assert.equal(motionTiming.maxDurationMs, 30000);

  const longSlide = blank("Presentación MP4", 1920, 1080);
  longSlide.motion = { speed: 0.7, holdSeconds: 20 };
  longSlide.layers.push(
    layer("text", "Titular", { text: "Resumen ejecutivo", fontSize: 56, x: 80, y: 120, width: 1200, height: 100, motion: { entrance: "fadeUp", step: 1 } }),
    layer("graphic", "Tabla", { style: "table", x: 80, y: 300, width: 1600, height: 420, motion: { entrance: "fade", dataReveal: true, step: 3 } }),
  );
  const summary = summarizeDocumentMotion(longSlide);
  assert.equal(summary.holdMs, 20000, "La pausa de 20 s no debe recortarse por el antiguo tope de 15 s");
  assert.ok(summary.totalDurationMs > 21000 && summary.totalDurationMs <= 30000);

  // 2) Modo `presentacion` escala progresivamente entre 10 y 20 s sin saturar portadas ligeras.
  const wordsOf = (n: number) => Array.from({ length: n }, (_, i) => `dato${i}`).join(" ");
  const makeSlide = (words: number, withTable = false) => {
    const base = blank("Deck", 1920, 1080);
    base.layers.push(layer("text", "T", { text: wordsOf(words), fontSize: 28, x: 80, y: 120, width: 1400, height: 300 }));
    if (withTable) base.layers.push(layer("graphic", "Tbl", { style: "table", x: 80, y: 460, width: 1400, height: 360 }));
    return base;
  };
  const lightPres = estimateSlideReadingPace(makeSlide(24), "presentacion").recommendedHoldSeconds;
  const midPres = estimateSlideReadingPace(makeSlide(60), "presentacion").recommendedHoldSeconds;
  const densePres = estimateSlideReadingPace(makeSlide(95, true), "presentacion").recommendedHoldSeconds;
  assert.ok(lightPres >= 10.0 && lightPres <= 12.0, `Portada presentación fuera de rango: ${lightPres}`);
  assert.ok(midPres > lightPres && midPres < densePres, `Debe escalar progresivamente: ${lightPres} < ${midPres} < ${densePres}`);
  assert.ok(densePres >= 18.0 && densePres <= 20.0, `Lámina densa presentación fuera de rango: ${densePres}`);

  // 3) Alias `holdSeconds: "presentacion"` / `"narrado"` se normaliza y resuelve a número limpio en v1.
  const rawPres: Record<string, unknown> = { motion: { feel: "suave", holdSeconds: "narrado" } };
  foldDocumentMotion(rawPres);
  assert.deepEqual(rawPres.motion, { feel: "suave", autoHold: true, holdPace: "presentacion" });

  const finalized = makeSlide(95, true);
  finalizeRecipeDocumentMotion(finalized, rawPres.motion as Parameters<typeof finalizeRecipeDocumentMotion>[1]);
  assert.equal(finalized.motion?.holdSeconds, densePres);
  assert.equal("holdPace" in (finalized.motion ?? {}), false);
  assert.doesNotThrow(() => documentSchema.parse(finalized));
});
