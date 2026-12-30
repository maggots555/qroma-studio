import assert from "node:assert/strict";
import test from "node:test";
import { ambientAudioPresets, ambientAudioProfiles, resolveAmbientSectionAt } from "../../src/editor/ambientAudioProfiles";
import { synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { motionExportFileName } from "../../src/editor/exportMotion";
import { applyChoreographChange, buildChoreographyPatches, normalizeChoreographChange } from "../../src/editor/motionChoreography";
import { looksLikeKpiNumber, isBackgroundTextureOverlay } from "../../src/editor/motionChoreographyRoles";
import { countVisibleSlideWords, estimateSlideReadingPace, finalizeRecipeDocumentMotion } from "../../src/editor/motionReadingPace";
import { measuredDocumentMotion, motionWarnings } from "../../src/editor/motionWarnings";
import { foldDocumentMotion } from "../../src/editor/recipeMotionFields";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition";

/**
 * Suite unitaria determinista de la Fase 10:
 * valida los 4 lotes (slug limpio en video, coreografía por roles sin `MOTION_NO_STAGGER`,
 * ritmo de lectura + `autoHold` + `MOTION_HOLD_TIGHT`, y evolución armónica musical A→A→B→A).
 */

test("Fase 10 Lote 1: motionExportFileName genera slugs ASCII limpios en MP4, WebM y GIF", () => {
  assert.equal(motionExportFileName("Reescribir el oficio · Animado", "mp4"), "reescribir-el-oficio-animado.mp4");
  assert.equal(motionExportFileName("Análisis & Datos — Edición 2026!", "webm"), "analisis-datos-edicion-2026.webm");
  assert.equal(motionExportFileName("Carrusel #1 (Borrador)", "gif"), "carrusel-1-borrador.gif");
  assert.equal(motionExportFileName("   ···   ", "mp4"), "animacion.mp4");
});

test("Fase 10 Lote 2: choreograph clasifica KPIs reales, barra de progreso en paso 0, conectores y cero MOTION_NO_STAGGER", () => {
  // 1) Distingue cifras KPI reales frente a años, ordinales, contadores de página y numeradores de tarjeta.
  assert.equal(looksLikeKpiNumber(layer("text", "KPI %", { text: "60 %", fontSize: 48 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI ×", { text: "450× más rápido", fontSize: 38 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI ×2", { text: "×2", fontSize: 42 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "Año rango", { text: "1760–2030", fontSize: 48 })), false);
  assert.equal(looksLikeKpiNumber(layer("text", "Año solo", { text: "2026", fontSize: 48 })), false);
  assert.equal(looksLikeKpiNumber(layer("text", "Ordinal", { text: "1.ª OLA", fontSize: 32 })), false);
  assert.equal(looksLikeKpiNumber(layer("text", "Num tarjeta", { text: "01", fontSize: 54 })), false);
  assert.equal(looksLikeKpiNumber(layer("text", "Página", { text: "01 / 12", fontSize: 28 })), false);

  // 2) Lámina editorial compleja 1920×1080 inspirada en "Reescribir el oficio".
  const doc = blank("Prueba F10 Lote 2", 1920, 1080);
  const eyebrow = layer("text", "Eyebrow", { text: "MAPA HISTÓRICO", fontSize: 15, x: 80, y: 60, width: 420, height: 26 });
  const headerRight = layer("text", "Encabezado común", { text: "REESCRIBIR EL OFICIO", fontSize: 14, x: 1320, y: 60, width: 520, height: 26 });
  const sep = layer("graphic", "Separador", { style: "ruleLine", x: 80, y: 226, width: 1760, height: 8 });
  const headline = layer("text", "Titular", { text: "Seis olas que reescribieron\nel trabajo moderno", fontSize: 56, x: 80, y: 100, width: 1100, height: 110 });
  const progress = layer("graphic", "Progreso presentación", { style: "progressBar", x: 80, y: 1004, width: 1580, height: 10 });
  const counter = layer("text", "Contador", { text: "02 / 12", fontSize: 16, x: 1684, y: 994, width: 156, height: 28 });
  const step1Card = layer("graphic", "Paso 1", { style: "plain", x: 80, y: 400, width: 400, height: 200 });
  const step1Num = layer("text", "Ley 01 num", { text: "01", fontSize: 54, x: 110, y: 430, width: 100, height: 68 });
  const step2Card = layer("graphic", "Paso 2", { style: "plain", x: 560, y: 400, width: 400, height: 200 });
  const kpi = layer("text", "Cifra KPI", { text: "60 %", fontSize: 52, x: 600, y: 440, width: 220, height: 66 });
  const conn = layer("graphic", "Conector 1-2", {
    style: "connector",
    x: 480,
    y: 490,
    width: 80,
    height: 20,
    connector: {
      start: { x: 1, y: 0.5, layerId: step1Card.id },
      end: { x: 0, y: 0.5, layerId: step2Card.id },
    },
  });
  const seal = layer("text", "Sello circular", { style: "textRing", text: "ADAPTACIÓN HUMANA", fontSize: 18, x: 1200, y: 260, width: 320, height: 320 });
  const doodle = layer("photo", "Garabato", { assetId: "studio-garabato-lupa", fit: "contain", x: 1600, y: 740, width: 140, height: 140 });
  const brandLogo = layer("logo", "Logo marca", { assetId: "studio-laptop", fit: "contain", x: 1680, y: 60, width: 120, height: 48 });

  const all = [
    ...doc.layers,
    eyebrow, headerRight, sep, headline, progress, counter,
    step1Card, step1Num, step2Card, kpi, conn, seal, doodle, brandLogo,
  ];
  const patches = buildChoreographyPatches(all, { preset: "editorial", canvasWidth: 1920, canvasHeight: 1080 });
  const byId = new Map(patches.map((p) => [p.id, p.patch.motion]));

  // Progreso de marco siempre en paso 0 con dataReveal y entrada fade limpia.
  assert.equal(byId.get(progress.id)?.step ?? 0, 0);
  assert.equal(byId.get(progress.id)?.dataReveal, true);
  assert.equal(byId.get(progress.id)?.entrance, "fade");

  // Separador y conector usan drawStroke; el conector hereda el paso del bloque destino (`end.layerId`), nunca paso 0.
  assert.equal(byId.get(sep.id)?.entrance, "drawStroke");
  assert.equal(byId.get(conn.id)?.entrance, "drawStroke");
  assert.equal(byId.get(conn.id)?.step, byId.get(step2Card.id)?.step);
  assert.ok((byId.get(conn.id)?.step ?? 0) >= 1);

  // `60 %` recibe countUp, pero el numerador `01` NO.
  assert.equal(byId.get(kpi.id)?.countUp, true);
  assert.equal(byId.get(step1Num.id)?.countUp, undefined);

  // Encabezado y contador de página entran con `fade` discreto.
  assert.equal(byId.get(eyebrow.id)?.entrance, "fade");
  assert.equal(byId.get(counter.id)?.entrance, "fade");

  // En editorial, el sello gira, el garabato flota y el logo de marca permanece quieto sin idle.
  assert.equal(byId.get(seal.id)?.idle, "spinSlow");
  assert.equal(byId.get(doodle.id)?.idle, "float");
  assert.equal(byId.get(brandLogo.id)?.idle, undefined);

  // Al aplicar los parches al documento, `motionWarnings` confirma 0 `MOTION_NO_STAGGER`.
  const patchedDoc = {
    ...doc,
    layers: all.map((item) => (byId.has(item.id) ? { ...item, motion: byId.get(item.id) } : item)),
  };
  const staggerWarnings = motionWarnings(patchedDoc).filter((w) => w.code === "MOTION_NO_STAGGER");
  assert.equal(staggerWarnings.length, 0);
});

test("Fase 10 Lote 3: ritmo de lectura (MOTION_HOLD_TIGHT, recommendedHoldSeconds y autoHold)", () => {
  const doc = blank("Lámina densa de datos", 1920, 1080);
  const title = layer("text", "Titular", {
    text: "Balance comparativo de cinco revoluciones tecnológicas en el empleo moderno",
    fontSize: 48,
    x: 80,
    y: 90,
    width: 1400,
    height: 76,
    motion: { entrance: "fadeUp", step: 1 },
  });
  const body = layer("text", "Cuerpo", {
    text: "Cada ola transformó la productividad en décadas sucesivas y creó ocupaciones nuevas que exigieron formación continua y redes de protección laboral más sólidas para todos.",
    fontSize: 22,
    x: 80,
    y: 200,
    width: 1200,
    height: 120,
    motion: { entrance: "fade", step: 2 },
  });
  const watermark = layer("text", "Marca agua", {
    text: "MUCHISIMAS PALABRAS OCULTAS EN MARCA DE AGUA TENUE QUE NO SE LEEN",
    fontSize: 120,
    opacity: 0.08,
    x: 80,
    y: 500,
    width: 1400,
    height: 200,
  });
  const footnote = layer("text", "Pie legal", {
    text: "Fuentes históricas de referencia muy largas en tipografía diminuta de pie de página",
    fontSize: 12,
    x: 80,
    y: 1020,
    width: 1400,
    height: 20,
  });
  const table = layer("graphic", "Tabla comparativa", {
    style: "table",
    x: 80,
    y: 360,
    width: 1600,
    height: 360,
    design: {
      tableData: {
        headers: ["Época", "Oficios nuevos", "Dividendo humano"],
        rows: [
          ["Vapor", "Mecánicos ferroviarios e ingenieros", "Bienes básicos accesibles"],
          ["Electricidad", "Electricistas y logística moderna", "Refrigeración y salud pública"],
          ["Digital", "Desarrolladores y analistas de datos", "Conocimiento y trabajo remoto"],
        ],
      },
    },
    motion: { entrance: "fade", dataReveal: true, step: 3 },
  });
  const denseDoc = { ...doc, layers: [...doc.layers, title, body, watermark, footnote, table] };

  // Cuenta texto + tabla ignorando marca de agua tenue y pie < 14 px.
  const words = countVisibleSlideWords(denseDoc.layers);
  assert.ok(words >= 50 && words < 95, `Palabras visibles esperadas entre 50 y 95, recibido ${words}`);

  const pace = estimateSlideReadingPace(denseDoc);
  assert.equal(pace.dataLayers, 1);
  assert.equal(pace.denseDataLayers, 1);
  assert.ok(pace.recommendedHoldSeconds >= 3.2 && pace.recommendedHoldSeconds <= 6);

  // Con pausa por defecto (1.8 s), `motionWarnings` emite `MOTION_HOLD_TIGHT` y `measuredDocumentMotion` reporta la sugerencia.
  const tight = motionWarnings(denseDoc).find((w) => w.code === "MOTION_HOLD_TIGHT");
  assert.ok(tight, "Debe avisar MOTION_HOLD_TIGHT cuando la pausa actual es corta para una lámina densa");
  assert.equal(tight.recommendedHoldSeconds, pace.recommendedHoldSeconds);
  assert.equal(measuredDocumentMotion(denseDoc)?.recommendedHoldSeconds, pace.recommendedHoldSeconds);

  // Al aplicar `choreograph` con `autoHold: true` (o `pausaAuto`), desaparece `MOTION_HOLD_TIGHT` y `doc` valida en v1.
  const rawChoreo: Record<string, unknown> = { op: "choreograph", preset: "datos", pausaAuto: "true" };
  normalizeChoreographChange(rawChoreo);
  assert.equal(rawChoreo.autoHold, true);

  const choreoDoc = structuredClone(denseDoc);
  applyChoreographChange(choreoDoc, { preset: "datos", autoHold: true }, (ref) => {
    const found = choreoDoc.layers.find((l) => l.name === ref);
    if (!found) throw Error("No encontrada");
    return found;
  });
  assert.equal(choreoDoc.motion?.holdSeconds, pace.recommendedHoldSeconds);
  assert.equal(motionWarnings(choreoDoc).find((w) => w.code === "MOTION_HOLD_TIGHT"), undefined);
  assert.doesNotThrow(() => documentSchema.parse(choreoDoc));

  // Alias `motion.holdSeconds: "auto"` se normaliza a `autoHold: true` y se resuelve a número al finalizar composición.
  const rawRecipe: Record<string, unknown> = { motion: { feel: "agil", holdSeconds: "auto" } };
  foldDocumentMotion(rawRecipe);
  assert.deepEqual(rawRecipe.motion, { feel: "agil", autoHold: true });

  const finalizedDoc = structuredClone(denseDoc);
  finalizeRecipeDocumentMotion(finalizedDoc, { feel: "agil", autoHold: true });
  assert.equal(finalizedDoc.motion?.feel, "agil");
  assert.equal(finalizedDoc.motion?.holdSeconds, pace.recommendedHoldSeconds);
  assert.equal("autoHold" in (finalizedDoc.motion ?? {}), false);
  assert.doesNotThrow(() => documentSchema.parse(finalizedDoc));

  // En series, `motion: { autoHold: true }` pasa la validación temprana sin error.
  const expanded = expandSeriesRecipe({
    name: "Serie F10 AutoHold",
    base: { type: "blank", width: 1080, height: 1080 },
    motion: { feel: "suave", autoHold: true },
    slides: [
      { name: "Slide 1", changes: [] },
      { name: "Slide 2", changes: [] },
    ],
  });
  assert.equal(expanded.length, 2);
});

test("Fase 10 Lote 4: ambientAudioSynth aplica forma musical A→A→B→A determinista y sin clics en videos largos", () => {
  // 1) Verifica el ciclo de secciones A (0) → A (1) → B (2) → A (3) → A (4).
  assert.equal(resolveAmbientSectionAt(2, 4, 4).section, "A");
  assert.equal(resolveAmbientSectionAt(20, 4, 4).section, "A");
  const midB = resolveAmbientSectionAt(36, 4, 4);
  assert.equal(midB.section, "B");
  assert.ok(midB.sectionBMix > 0.99);
  assert.equal(resolveAmbientSectionAt(52, 4, 4).section, "A");

  // 2) Comprueba los 4 presets en un clip largo que atraviesa la transición A→B.
  for (const preset of ambientAudioPresets) {
    const profile = ambientAudioProfiles[preset];
    const cycleSec = profile.chordSeconds * profile.chords.length;
    const targetMs = Math.round((cycleSec * 2 + 4) * 1000);
    const pcm1 = synthesizeAmbientAudioPcm(preset, targetMs, { fadeInSeconds: 0.1, fadeOutSeconds: 0.1 });
    const pcm2 = synthesizeAmbientAudioPcm(preset, targetMs, { fadeInSeconds: 0.1, fadeOutSeconds: 0.1 });

    // Determinismo exacto en muestra clave de Sección B.
    const boundaryFrame = Math.round(cycleSec * 2 * pcm1.sampleRate);
    const sampleInB = boundaryFrame + Math.round(1.5 * pcm1.sampleRate);
    const sampleInA = Math.round(1.5 * pcm1.sampleRate);
    assert.equal(pcm1.channels[0]![sampleInB], pcm2.channels[0]![sampleInB]);

    // Sección B suena realmente distinta a Sección A (diferencia de energía/forma de onda).
    let diffEnergy = 0;
    for (let k = 0; k < 2400; k += 1) {
      diffEnergy += Math.abs(pcm1.channels[0]![sampleInA + k]! - pcm1.channels[0]![sampleInB + k]!);
    }
    assert.ok(diffEnergy > 20, `${preset}: la sección B debe diferenciarse armónicamente de A`);

    // Transición A→B sin clics (salto muestra a muestra suave en una ventana de ±200 muestras) y pico <= 1.
    let maxStep = 0;
    let peak = 0;
    for (let i = Math.max(1, boundaryFrame - 200); i < Math.min(pcm1.totalFrames, boundaryFrame + 200); i += 1) {
      const a = pcm1.channels[0]![i - 1]!;
      const b = pcm1.channels[0]![i]!;
      maxStep = Math.max(maxStep, Math.abs(b - a));
      peak = Math.max(peak, Math.abs(b), Math.abs(pcm1.channels[1]![i]!));
    }
    assert.ok(maxStep < 0.08, `${preset}: salto brusco en transición A→B (${maxStep})`);
    assert.ok(peak <= 1.0, `${preset}: pico fuera de rango (${peak})`);
  }
});

test("Fase 10.1 Lote 1: choreograph omite texturas de papel/rejilla a pantalla completa pero respeta adornos chicos y onlyIds", () => {
  const doc = blank("Cuaderno F10.1", 1080, 1350);
  const paper = layer("graphic", "Trama papel", { style: "patNotebook", x: 0, y: 0, width: 1080, height: 1350, opacity: 0.14 });
  const grid = layer("graphic", "Malla técnica", { style: "techGrid", x: 0, y: 0, width: 1080, height: 1350, opacity: 0.12 });
  const smallSwatch = layer("graphic", "Muestra textura", { style: "patHalftone", x: 80, y: 600, width: 260, height: 200 });
  const title = layer("text", "Titular", { text: "Diseño limpio", fontSize: 56, x: 80, y: 120, width: 900, height: 100 });

  assert.equal(isBackgroundTextureOverlay(paper, 1080, 1350), true);
  assert.equal(isBackgroundTextureOverlay(grid, 1080, 1350), true);
  assert.equal(isBackgroundTextureOverlay(smallSwatch, 1080, 1350), false);

  const patches = buildChoreographyPatches([...doc.layers, paper, grid, smallSwatch, title], {
    preset: "editorial",
    canvasWidth: 1080,
    canvasHeight: 1350,
  });
  const ids = new Set(patches.map((p) => p.id));
  assert.equal(ids.has(paper.id), false, "Trama papel a pantalla completa debe quedar fija");
  assert.equal(ids.has(grid.id), false, "Malla técnica a pantalla completa debe quedar fija");
  assert.equal(ids.has(smallSwatch.id), true, "Patrón decorativo parcial sí debe coreografiarse");
  assert.equal(ids.has(title.id), true);

  // Si se pide explícitamente con `onlyIds`, sí permite animarla; y `limpiar` también limpia una textura animada.
  const explicit = buildChoreographyPatches([paper], {
    preset: "editorial",
    canvasWidth: 1080,
    canvasHeight: 1350,
    onlyIds: new Set([paper.id]),
  });
  assert.equal(explicit.length, 1);

  const animatedPaper = { ...paper, motion: { entrance: "fade" as const } };
  const cleaned = buildChoreographyPatches([animatedPaper], {
    preset: "limpiar",
    canvasWidth: 1080,
    canvasHeight: 1350,
  });
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0]!.patch.motion, undefined);
});

test("Fase 10.1 Lote 2: looksLikeKpiNumber ignora años embebidos y códigos entre corchetes sin perder KPIs reales", () => {
  // Falsos positivos corregidos:
  assert.equal(looksLikeKpiNumber(layer("badge", "Tag realidad", { text: "REALIDAD 2026" })), false);
  assert.equal(looksLikeKpiNumber(layer("badge", "Etiqueta portada", { text: "GUÍA HONESTA · 2026" })), false);
  assert.equal(looksLikeKpiNumber(layer("badge", "Tok 1", { text: "In\n[641]" })), false);
  assert.equal(looksLikeKpiNumber(layer("badge", "Tok 2", { text: "teli\n[1842]" })), false);
  assert.equal(looksLikeKpiNumber(layer("badge", "Versión", { text: "Qroma v2.0" })), false);
  assert.equal(looksLikeKpiNumber(layer("badge", "Issue", { text: "Caso #12" })), false);

  // Métricas reales conservadas (incluso cuando coexisten con un año calendario):
  assert.equal(looksLikeKpiNumber(layer("text", "KPI 1", { text: "1,200 M\nusuarios (fin 2025)", fontSize: 38 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI 2", { text: "$581.7 B\ninversión 2026", fontSize: 38 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI 3", { text: "~280×\nnivel GPT", fontSize: 38 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI 4", { text: "39 % cambiará para 2030", fontSize: 32 })), true);
  assert.equal(looksLikeKpiNumber(layer("text", "KPI 5", { text: "2000 usuarios", fontSize: 34 })), true);
});

test("Fase 10.1 Lote 3: estimateSlideReadingPace produce contraste rítmico progresivo sin saturar portadas en 6 s", () => {
  const wordsOf = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(" ");
  const makeDoc = (wordCount: number, chartStyle?: "barChart" | "table") => {
    const base = blank("Pace", 1080, 1350);
    const layers = [
      ...base.layers,
      layer("text", "Texto", { text: wordsOf(wordCount), fontSize: 28, x: 80, y: 120, width: 900, height: 400 }),
    ];
    if (chartStyle) {
      layers.push(layer("graphic", "Datos", { style: chartStyle, x: 80, y: 560, width: 900, height: 360 }));
    }
    return { ...base, layers };
  };

  const coverLight = estimateSlideReadingPace(makeDoc(24)).recommendedHoldSeconds;
  const coverEditorial = estimateSlideReadingPace(makeDoc(48)).recommendedHoldSeconds;
  const midChart = estimateSlideReadingPace(makeDoc(64, "barChart")).recommendedHoldSeconds;
  const denseTable = estimateSlideReadingPace(makeDoc(90, "table")).recommendedHoldSeconds;

  assert.ok(coverLight >= 2.0 && coverLight <= 2.8, `Portada ligera fuera de rango: ${coverLight}`);
  assert.ok(coverEditorial >= 3.2 && coverEditorial <= 4.2, `Portada editorial no debe saturar 6 s: ${coverEditorial}`);
  assert.ok(midChart > coverEditorial && midChart < denseTable, `Debe crecer progresivamente: ${coverEditorial} < ${midChart} < ${denseTable}`);
  // Desde Fase 11 el techo de holdSeconds subió a 12 s, por lo que una lámina densa con 90 palabras + tabla supera los 6 s sin saturarse.
  assert.ok(denseTable >= 5.5 && denseTable <= 7.5, `Lámina densa con tabla fuera de rango: ${denseTable}`);
});
