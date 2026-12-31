import assert from "node:assert/strict";
import { test } from "node:test";
import { blank, layer } from "../../src/editor/model";
import { planBubbleSeparate } from "../../src/editor/bubbleOverlapWarning";
import { planGroupCardFit } from "../../src/editor/containerGroupFit";
import { planConnectorClearance } from "../../src/editor/connectorClearance";
import { canvasLeaveKind } from "../../src/editor/unsavedLeave";
import { planStartup } from "../../src/editor/startupPlan";
import {
  baseWaitingConfirm, canSendNow, composerSendBlocked, planBoundOpen,
} from "../../src/editor/pendingResultPlan";
import { planChatOpen } from "../../src/editor/openConversation";
import { duplicateAsNextSlide, nextSlideName, planApplyMotionToSeries, planDuplicateSlideSeries } from "../../src/editor/seriesPlan";
import { moveSlideOrder, planDeckExportSlides } from "../../src/editor/exportDeck";
import { planPhotoPalette } from "../../src/editor/photoPalette";
import { planSelectionStack } from "../../src/editor/selectionStackPlan";
import { planSelectionTransform } from "../../src/editor/selectionTransform";
import { planMotionPlayback, playbackSceneTimeMs } from "../../src/editor/motionPlaybackPlan";
import {
  buildSelectionMotionPatches,
  planDocumentChoreography,
  planSelectionMotion,
  sharedSelectionMotion,
} from "../../src/editor/motionChoreography";
import { buildSeriesPreviewTimeline, planSeriesPreviewPlayback, resolveSeriesPreviewAt, type SeriesPreviewPlaybackState } from "../../src/editor/seriesPreviewPlan";
import { planMotionExportSlides, planMotionExportTimeline } from "../../src/editor/exportMotion";
import { applyExportSpeedMultiplier, documentWithMotion } from "../../src/editor/documentMotion";
import { motionTiming } from "../../src/editor/layerMotion";
import { describeSmartBgResult, planSmartBgAction } from "../../src/editor/smartBgPlan";

test("el arranque no abre una muestra si el editor se cerró a propósito", () => {
  assert.equal(planStartup({
    scratchOutsideLibrary: false, editorClosed: true, hasInitial: true,
  }), "library");
  assert.equal(planStartup({
    scratchOutsideLibrary: false, editorClosed: false, hasInitial: false,
  }), "library");
});

test("un borrador local fuera de la biblioteca gana al último diseño", () => {
  assert.equal(planStartup({
    scratchOutsideLibrary: true, editorClosed: true, hasInitial: true,
  }), "scratch");
});

test("sin borrador y sin cierre, el arranque recupera el último diseño", () => {
  assert.equal(planStartup({
    scratchOutsideLibrary: false, editorClosed: false, hasInitial: true,
  }), "last");
});

test("un editor apagado no pide guardar al crear otra plantilla", () => {
  const canvas = blank("Muestra", 1080, 1080);
  const changed = { ...canvas, name: "Cambiada" };
  assert.equal(canvasLeaveKind({
    editorOpen: false, canvas, inLibrary: () => false, scratchId: "borrador",
    failed: true, saved: changed,
  }), null);
  assert.equal(canvasLeaveKind({
    editorOpen: true, canvas, inLibrary: () => false, scratchId: "borrador",
    failed: false, saved: undefined,
  }), "scratch");
  assert.equal(canvasLeaveKind({
    editorOpen: true, canvas, inLibrary: () => true, scratchId: null,
    failed: false, saved: changed,
  }), "draft");
});

test("el envío y la confirmación manual del chat respetan el estado actual", () => {
  assert.equal(canSendNow({ hasText: true, working: false, saving: false, pendingOpen: false }), true);
  assert.equal(canSendNow({ hasText: false, working: false, saving: false, pendingOpen: false }), false);
  assert.equal(canSendNow({ hasText: true, working: true, saving: false, pendingOpen: false }), false);
  assert.equal(composerSendBlocked({ saving: false, changedCanvas: false }), false);
  assert.equal(composerSendBlocked({ saving: false, changedCanvas: true }), true);
  assert.equal(baseWaitingConfirm({
    pendingOpen: null, busy: false, changedCanvas: true, conversationId: "chat-1",
  }), "chat-1");
  assert.equal(baseWaitingConfirm({
    pendingOpen: "chat-2", busy: true, changedCanvas: false, conversationId: "chat-1",
  }), "chat-2");
  assert.equal(planBoundOpen({ hasFile: true, edited: true, canvasStill: true }), "confirm-edits");
  assert.equal(planBoundOpen({ hasFile: true, edited: false, canvasStill: true }), "ready");
});

test("abrir una conversación local solo apunta al borrador abierto o a una plantilla de la biblioteca", () => {
  const row = {
    id: "chat-1", title: "Demo", updated: "2026-12-03T00:00:00.000Z",
    hasDesign: false, messages: [], qroma: null, documentId: "doc-1",
  };
  assert.deepEqual(planChatOpen(row, new Set(["doc-1"]), null), { kind: "library", documentId: "doc-1" });
  assert.deepEqual(planChatOpen(row, new Set(), "doc-1"), { kind: "current" });
  assert.deepEqual(planChatOpen(row, new Set(), null), { kind: "missing" });
});

test("duplicar como nueva lámina incrementa la numeración y crea una copia independiente", () => {
  assert.equal(nextSlideName("Salud mental 01"), "Salud mental 02");
  assert.equal(nextSlideName("Lámina 9"), "Lámina 10");
  assert.equal(nextSlideName("Carrusel"), "Carrusel (2)");
  assert.equal(nextSlideName("Carrusel (2)"), "Carrusel (3)");

  const original = blank("Guía 01", 1080, 1350, "#f7f3eb");
  const next = duplicateAsNextSlide(original);
  assert.notEqual(next.id, original.id);
  assert.equal(next.name, "Guía 02");
  assert.equal(next.type, "template");
  assert.equal(next.revision, 0);
  assert.equal(next.layers[0]?.color, "#f7f3eb");

  // Cuando la lámina ya pertenece a una serie, la copia hereda id/nombre y avanza el número de orden.
  const slide1 = { ...original, series: { id: "guia-1", name: "Guía semanal", order: 1 } };
  const slide2 = duplicateAsNextSlide(slide1);
  assert.deepEqual(slide2.series, { id: "guia-1", name: "Guía semanal", order: 2 });
  const slide3 = duplicateAsNextSlide(slide1, [slide1, slide2]);
  assert.deepEqual(slide3.series, { id: "guia-1", name: "Guía semanal", order: 3 });

  // Punto 5: una plantilla ya guardada (revision > 0) sin serie genera vínculo compartido 1 y 2.
  const savedLoose = { ...original, revision: 1 };
  const paired = planDuplicateSlideSeries(savedLoose, [savedLoose], "guia-abc12345");
  assert.deepEqual(paired.originalSeries, { id: "guia-abc12345", name: "Guía", order: 1 });
  assert.deepEqual(paired.copySeries, { id: "guia-abc12345", name: "Guía", order: 2 });

  // Un borrador sin guardar (revision === 0) no crea vínculo prematuro.
  const scratchPlan = planDuplicateSlideSeries(original, []);
  assert.equal(scratchPlan.originalSeries, undefined);
  assert.equal(scratchPlan.copySeries, undefined);
});

test("planDeckExportSlides reúne la serie ordenada y prioriza la versión abierta", () => {
  const s1 = { ...blank("Portada", 1080, 1350), id: "s1", series: { id: "serie-a", name: "Mi serie", order: 1 } };
  const s2 = { ...blank("Paso 2", 1080, 1350), id: "s2", series: { id: "serie-a", name: "Mi serie", order: 2 } };
  const other = { ...blank("Suelta", 1080, 1350), id: "other" };
  const editedS1 = { ...s1, name: "Portada editada" };

  const plan = planDeckExportSlides(editedS1, [s2, s1, other]);
  assert.equal(plan.isSeries, true);
  assert.equal(plan.title, "Mi serie");
  assert.deepEqual(plan.slides.map((doc) => doc.name), ["Portada editada", "Paso 2"]);

  const single = planDeckExportSlides(other, [s1, s2, other]);
  assert.equal(single.isSeries, false);
  assert.deepEqual(single.slides.map((doc) => doc.id), ["other"]);

  assert.deepEqual(moveSlideOrder(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(moveSlideOrder(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
  assert.deepEqual(moveSlideOrder(["a", "b", "c"], 2, 1), ["a", "b", "c"]);
});

test("planBubbleSeparate mueve el globo junto con su texto interior y bloquea cuando corresponde", () => {
  const bubble = layer("graphic", "Globo", {
    style: "speechBubble", x: 500, y: 300, width: 260, height: 110, color: "#ffffff",
  });
  const text = layer("text", "Texto globo", {
    x: 530, y: 320, width: 200, height: 50, text: "Hola mundo",
  });
  const layers = [bubble, text];

  const plan = planBubbleSeparate(bubble, layers, { suggestedShift: { dx: 0, dy: -16 } });
  assert.equal(plan.disabled, false);
  assert.equal(plan.includesInnerText, true);
  assert.equal(plan.updates.length, 2);
  assert.deepEqual(plan.updates[0], { id: bubble.id, patch: { x: 500, y: 284 } });
  assert.deepEqual(plan.updates[1], { id: text.id, patch: { x: 530, y: 304 } });

  const locked = planBubbleSeparate({ ...bubble, locked: true }, layers, { suggestedShift: { dx: 0, dy: -16 } });
  assert.equal(locked.disabled, true);
  assert.equal(planBubbleSeparate(bubble, layers, null).disabled, true);
});

test("planGroupCardFit habilita la igualación solo en dos o más contenedores desbloqueados con contenido", () => {
  const cardA = layer("graphic", "Tarjeta A", { style: "plain", x: 80, y: 120, width: 300, height: 220 });
  const textA = layer("text", "Texto A", { x: 100, y: 140, width: 260, height: 80, text: "Uno" });
  const cardB = layer("graphic", "Tarjeta B", { style: "plain", x: 420, y: 120, width: 300, height: 220 });
  const textB = layer("text", "Texto B", { x: 440, y: 140, width: 260, height: 140, text: "Dos" });
  const all = [cardA, textA, cardB, textB];

  const ok = planGroupCardFit([cardA, cardB], all);
  assert.equal(ok.visible, true);
  assert.equal(ok.disabled, false);

  // Mezclar una capa que no es contenedor oculta el panel de contenedores.
  assert.equal(planGroupCardFit([cardA, textA], all).visible, false);
  // Si alguna tarjeta está bloqueada, girada o vacía, sigue visible pero deshabilitada con motivo claro.
  assert.equal(planGroupCardFit([{ ...cardA, locked: true }, cardB], all).disabled, true);
  assert.equal(planGroupCardFit([{ ...cardA, rotation: 10 }, cardB], all).disabled, true);
  assert.equal(planGroupCardFit([cardA, cardB], [cardA, textA, cardB]).disabled, true);
});

test("planConnectorClearance muestra aviso y ruta alternativa al detectar cruces en conectores conectados", () => {
  const doc = blank("Plan conector", 1080, 900);
  const startCard = layer("graphic", "A", { style: "plain", x: 80, y: 120, width: 220, height: 120 });
  const middleCard = layer("graphic", "Obstáculo", { style: "plain", x: 400, y: 130, width: 200, height: 110 });
  const endCard = layer("graphic", "B", { style: "plain", x: 740, y: 120, width: 220, height: 120 });
  const freeConn = layer("graphic", "Libre", {
    style: "connector", x: 100, y: 500, width: 200, height: 20,
    connector: { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 }, thickness: 6, route: "straight" },
  });
  const crossingConn = layer("graphic", "Conector", {
    style: "connector", x: 300, y: 180, width: 440, height: 20,
    connector: {
      start: { x: 0.5, y: 1, layerId: startCard.id },
      end: { x: 0.5, y: 1, layerId: endCard.id },
      thickness: 6, route: "curve", bend: 0.5, curve: 0.75,
    },
  });
  doc.layers.push(startCard, middleCard, endCard, freeConn, crossingConn);

  // Un conector libre sin extremos conectados no muestra el control.
  assert.equal(planConnectorClearance(freeConn, doc.layers).visible, false);

  const plan = planConnectorClearance(crossingConn, doc.layers);
  assert.equal(plan.visible, true);
  assert.equal(plan.crossing?.crossed, "Obstáculo");
  assert.equal(plan.canOptimize, true);
  assert.ok(plan.suggestedPatch !== null);
  assert.match(plan.summary ?? "", /Obstáculo/);

  // Un conector bloqueado sigue informando el cruce pero deshabilita la modificación automática.
  const lockedPlan = planConnectorClearance({ ...crossingConn, locked: true }, doc.layers);
  assert.equal(lockedPlan.visible, true);
  assert.equal(lockedPlan.canOptimize, false);

  // Un callout fijado a un punto interior de una foto mantiene el pin fijo al sugerir ruta sin cruces.
  const pinDoc = blank("Callout plan", 1080, 900, "#0b1628");
  const card = layer("graphic", "Tarjeta", { style: "plain", x: 560, y: 120, width: 320, height: 100, color: "#132440" });
  const blocker = layer("graphic", "Bloqueo", { style: "plain", x: 610, y: 245, width: 200, height: 55, color: "#1e293b" });
  const photo = layer("photo", "Placa", { x: 240, y: 340, width: 600, height: 300, assetId: "studio-tarjeta-madre-laptop" });
  const pinConn = layer("graphic", "Pin", {
    style: "connector", x: 500, y: 220, width: 200, height: 260, color: "#38d9a9",
    connector: {
      start: { x: 0.5, y: 1, layerId: card.id },
      end: { x: 0.52, y: 0.46, layerId: photo.id },
      thickness: 3, route: "straight",
    },
  });
  pinDoc.layers.push(card, blocker, photo, pinConn);
  const pinPlan = planConnectorClearance(pinConn, pinDoc.layers);
  assert.equal(pinPlan.visible, true);
  assert.equal(pinPlan.crossing?.crossed, "Bloqueo");
  assert.equal(pinPlan.canOptimize, true);
  assert.equal(pinPlan.suggestedPatch?.connector?.end?.x, 0.52);
  assert.equal(pinPlan.suggestedPatch?.connector?.end?.y, 0.46);
});

test("planPhotoPalette muestra la acción solo cuando hay fotos visibles con imagen y deduplica assetId", () => {
  const emptyDoc = blank("Sin fotos", 1080, 1080);
  assert.deepEqual(planPhotoPalette(emptyDoc), { visible: false, photoAssetIds: [] });

  const photoA = layer("photo", "Foto A", { assetId: "studio-taza-cafe", visible: true, opacity: 1 });
  const photoADup = layer("photo", "Foto A copia", { assetId: "studio-taza-cafe", visible: true, opacity: 0.8 });
  const photoHidden = layer("photo", "Foto oculta", { assetId: "studio-laptop", visible: false, opacity: 1 });
  const photoGhost = layer("photo", "Foto transparente", { assetId: "studio-audifonos", visible: true, opacity: 0 });
  const photoEmpty = layer("photo", "Foto vacía", { assetId: null, visible: true, opacity: 1 });
  const photoB = layer("photo", "Foto B", { assetId: "studio-camara", visible: true, opacity: 1 });
  const doc = { ...emptyDoc, layers: [emptyDoc.layers[0], photoA, photoADup, photoHidden, photoGhost, photoEmpty, photoB] };

  assert.deepEqual(planPhotoPalette(doc), {
    visible: true,
    photoAssetIds: ["studio-taza-cafe", "studio-camara"],
  });
});

test("planSelectionTransform habilita escala y giro múltiple solo en 2+ capas desbloqueadas", () => {
  const card = layer("graphic", "Marco", { x: 100, y: 120, width: 300, height: 360 });
  const title = layer("text", "Pie", { x: 120, y: 420, width: 260, height: 48, text: "Recuerdo" });
  const all = [card, title];

  // Con menos de dos capas el panel no aparece.
  assert.equal(planSelectionTransform([card], all).visible, false);

  // Con dos capas desbloqueadas queda habilitado con su caja envolvente.
  const ok = planSelectionTransform([card, title], all);
  assert.equal(ok.visible, true);
  assert.equal(ok.disabled, false);
  assert.deepEqual(ok.bounds, { x: 100, y: 120, width: 300, height: 360 });

  // Si alguna capa está bloqueada, sigue visible pero deshabilitado con motivo claro.
  const locked = planSelectionTransform([{ ...card, locked: true }, title], all);
  assert.equal(locked.visible, true);
  assert.equal(locked.disabled, true);
  assert.match(locked.reason ?? "", /Desbloquea/);
});

test("planSelectionStack habilita apilado solo en 2+ capas desbloqueadas sin conectores fijos", () => {
  const a = layer("graphic", "Tarjeta A", { x: 80, y: 100, width: 300, height: 120 });
  const b = layer("graphic", "Tarjeta B", { x: 80, y: 300, width: 300, height: 120 });
  assert.equal(planSelectionStack([a]).visible, false);
  assert.deepEqual(planSelectionStack([a, b]), { visible: true, enabled: true });

  const locked = planSelectionStack([a, { ...b, locked: true }]);
  assert.equal(locked.visible, true);
  assert.equal(locked.enabled, false);

  const attachedConn = layer("graphic", "Flecha", {
    style: "connector",
    connector: { start: { x: 0, y: 0.5, layerId: a.id }, end: { x: 1, y: 0.5 }, thickness: 3, route: "straight" },
  });
  assert.equal(planSelectionStack([a, attachedConn]).enabled, false);
});

test("planMotionPlayback controla reproducción, pausa, búsqueda y vuelve a reposo al editar", () => {
  const idle = { status: "idle" as const, timeMs: 0 };
  assert.equal(playbackSceneTimeMs(idle), undefined);

  // En un documento sin animaciones (duración 0) nunca sale de reposo.
  assert.deepEqual(planMotionPlayback(idle, { type: "play" }, 0), idle);

  // Reproducir desde reposo arranca en 0 ms y expone el reloj a Scene.
  const playing = planMotionPlayback(idle, { type: "play" }, 3200);
  assert.deepEqual(playing, { status: "playing", timeMs: 0 });
  assert.equal(playbackSceneTimeMs(playing), 0);

  // Avanzar más allá del final pausa en el último milisegundo para revisar el estado asentado.
  const ended = planMotionPlayback(playing, { type: "tick", timeMs: 3500 }, 3200);
  assert.deepEqual(ended, { status: "paused", timeMs: 3200 });

  // Volver a pulsar Play desde el final reinicia el clip en 0 ms.
  assert.deepEqual(planMotionPlayback(ended, { type: "play" }, 3200), { status: "playing", timeMs: 0 });

  // Mover el deslizador acota al rango y deja en pausa; editar el documento regresa a modo editable.
  const scrubbed = planMotionPlayback(playing, { type: "seek", timeMs: 1200 }, 3200);
  assert.deepEqual(scrubbed, { status: "paused", timeMs: 1200 });
  assert.deepEqual(planMotionPlayback(scrubbed, { type: "documentEdited" }, 3200), idle);
  assert.deepEqual(planMotionPlayback(playing, { type: "documentChanged" }, 3200), idle);
});

test("planMotionExportTimeline rechaza documentos sin animación y acota FPS para WebM y GIF", () => {
  const doc = blank("Clip", 1080, 1350);
  assert.throws(() => planMotionExportTimeline([doc], { format: "gif" }), /animación/);

  const animated = {
    ...doc,
    layers: [
      doc.layers[0],
      layer("photo", "Personaje", { assetId: "studio-garabato-ok", motion: { idle: "float" } }),
    ],
  };
  const gifPlan = planMotionExportTimeline([animated], { format: "gif", fps: 15, maxDimension: 640 });
  assert.equal(gifPlan.format, "gif");
  assert.equal(gifPlan.height, 640);
  assert.equal(gifPlan.frames.length, Math.round((motionTiming.idleCycleMs / 1000) * 15));
  // En bucle `idle` puro, el último cuadro queda un paso antes de cerrar el ciclo para evitar cuadro duplicado.
  assert.ok(gifPlan.frames.at(-1)!.slideTimeMs < motionTiming.idleCycleMs);
});

test("planMotionExportSlides habilita WebM/GIF en láminas animadas o en cualquier serie de 2+ láminas", () => {
  const standaloneStatic = blank("Suelto", 1080, 1080);
  assert.equal(planMotionExportSlides(standaloneStatic, [standaloneStatic]).canExport, false);

  const standaloneAnimated = {
    ...standaloneStatic,
    layers: [
      standaloneStatic.layers[0],
      layer("text", "Título", { text: "Hola", motion: { entrance: "fadeUp", step: 0 } }),
    ],
  };
  const animatedPlan = planMotionExportSlides(standaloneAnimated, [standaloneAnimated]);
  assert.equal(animatedPlan.canExport, true);
  assert.equal(animatedPlan.isSeries, false);
  assert.equal(animatedPlan.currentHasMotion, true);

  // En una serie de 2+ láminas, aunque sean estáticas, habilita exportación de serie con transiciones.
  const slideA = { ...blank("L1", 1080, 1350), id: "a", series: { id: "s", name: "Guía", order: 1 } };
  const slideB = { ...blank("L2", 1080, 1350), id: "b", series: { id: "s", name: "Guía", order: 2 } };
  const seriesPlan = planMotionExportSlides(slideA, [slideB, slideA]);
  assert.equal(seriesPlan.canExport, true);
  assert.equal(seriesPlan.isSeries, true);
  assert.equal(seriesPlan.title, "Guía");
  assert.deepEqual(seriesPlan.slides.map((d) => d.id), ["a", "b"]);
});

test("documentWithMotion y speedMultiplier ajustan el plan de exportación sin mutar el documento", () => {
  const base = {
    ...blank("Animada", 1080, 1350),
    layers: [
      blank("Animada", 1080, 1350).layers[0],
      layer("text", "Titular", { motion: { entrance: "fadeUp", step: 1 } }),
    ],
  };
  const slower = documentWithMotion(base, { speed: 0.75, holdSeconds: 2.5 });
  assert.equal(base.motion, undefined);
  assert.deepEqual(slower.motion, { speed: 0.75, holdSeconds: 2.5 });

  const basePlan = planMotionExportTimeline([base], { format: "webm", fps: 24 });
  const slowerPlan = planMotionExportTimeline([slower], { format: "webm", fps: 24 });
  const boostedPlan = planMotionExportTimeline([applyExportSpeedMultiplier(slower, 1.5)], { format: "webm", fps: 24 });
  assert.ok(slowerPlan.totalDurationMs > basePlan.totalDurationMs);
  assert.ok(boostedPlan.totalDurationMs < slowerPlan.totalDurationMs);
  assert.equal(slower.motion?.speed, 0.75);
});

test("planApplyMotionToSeries prepara copias con el mismo doc.motion solo para láminas hermanas de la serie", () => {
  const s1 = { ...blank("L1", 1080, 1350), id: "l1", series: { id: "ser", name: "Guía", order: 1 }, motion: { speed: 0.8, holdSeconds: 2.5 } };
  const s2 = { ...blank("L2", 1080, 1350), id: "l2", series: { id: "ser", name: "Guía", order: 2 } };
  const other = { ...blank("Otra", 1080, 1350), id: "o1", series: { id: "otra", name: "Otra", order: 1 } };
  const plan = planApplyMotionToSeries(s1, [s1, s2, other], s1.motion);
  assert.equal(plan.seriesName, "Guía");
  assert.equal(plan.totalSlides, 2);
  assert.equal(plan.targets.length, 1);
  assert.equal(plan.targets[0].id, "l2");
  assert.deepEqual(plan.targets[0].motion, { speed: 0.8, holdSeconds: 2.5 });
  assert.equal(s2.motion, undefined);
});

test("seriesPreviewPlan encadena segmentos, resuelve transiciones y navega entre láminas", () => {
  const s1 = { ...blank("L1", 640, 640), id: "p1", series: { id: "ser", name: "Demo", order: 1, autoAdvanceSeconds: 2 } };
  const s2 = { ...blank("L2", 640, 640), id: "p2", series: { id: "ser", name: "Demo", order: 2, transition: "push" as const, autoAdvanceSeconds: 3 } };
  // En modo "auto" respeta `doc.series.transition` de cada lámina ("push" en L2).
  const timeline = buildSeriesPreviewTimeline([s1, s2], { transition: "auto" });
  assert.equal(timeline.totalDurationMs, 5000);
  assert.equal(timeline.segments[0].transition, "none");
  assert.equal(timeline.segments[1].transition, "push");

  // Una selección explícita en el visor sobrescribe en vivo la transición de la serie.
  const forcedWipe = buildSeriesPreviewTimeline([s1, s2], { transition: "wipe" });
  assert.equal(forcedWipe.segments[0].transition, "none");
  assert.equal(forcedWipe.segments[1].transition, "wipe");

  // En t = 2150 ms estamos dentro de la transición push de la lámina 2.
  const inTransition = resolveSeriesPreviewAt(timeline, 2150);
  assert.equal(inTransition.slideIndex, 1);
  assert.equal(inTransition.slideTimeMs, 150);
  assert.equal(inTransition.transition?.kind, "push");
  assert.ok((inTransition.transition?.progress ?? 0) > 0 && (inTransition.transition?.progress ?? 0) < 1);

  // Salto durante reproducción activa + avance incremental: nunca regresa atrás.
  let state: SeriesPreviewPlaybackState = { status: "paused", timeMs: 0 };
  state = planSeriesPreviewPlayback(state, { type: "play" }, timeline);
  state = planSeriesPreviewPlayback(state, { type: "advance", deltaMs: 300 }, timeline);
  assert.equal(state.timeMs, 300);
  state = planSeriesPreviewPlayback(state, { type: "jumpSlide", slideIndex: 1 }, timeline);
  assert.equal(state.status, "playing");
  assert.equal(state.timeMs, 2000);
  state = planSeriesPreviewPlayback(state, { type: "advance", deltaMs: 250 }, timeline);
  assert.equal(state.timeMs, 2250);
  state = planSeriesPreviewPlayback(state, { type: "advance", deltaMs: 5000 }, timeline);
  assert.equal(state.status, "paused");
  assert.equal(state.timeMs, 5000);
  // Al volver a pulsar Play al final, reinicia limpiamente desde 0.
  state = planSeriesPreviewPlayback(state, { type: "play" }, timeline);
  assert.equal(state.status, "playing");
  assert.equal(state.timeMs, 0);
});

test("planSelectionMotion habilita animación en lote solo con 2+ capas y respeta bloqueos y drawStroke", () => {
  const bg = blank("Lote", 800, 800).layers[0];
  const title = layer("text", "Titular", { x: 40, y: 60, width: 400, height: 80, text: "Hola" });
  const rule = layer("graphic", "Línea", { style: "ruleLine", x: 40, y: 180, width: 300, height: 8 });
  const locked = layer("text", "Fija", { x: 40, y: 260, locked: true, text: "Quieta" });

  assert.equal(planSelectionMotion([title]).visible, false);
  const onlyLocked = planSelectionMotion([bg, locked]);
  assert.equal(onlyLocked.visible, true);
  assert.equal(onlyLocked.enabled, false);

  const mixed = planSelectionMotion([title, rule, locked]);
  assert.equal(mixed.visible, true);
  assert.equal(mixed.enabled, true);
  assert.equal(mixed.eligibleCount, 2);

  // drawStroke en lote se aplica en ruleLine y cae a fade en text sin romper el contrato.
  const strokePatches = buildSelectionMotionPatches([title, rule, locked], { kind: "patch", patch: { entrance: "drawStroke" } });
  assert.equal(strokePatches.length, 2);
  assert.equal(strokePatches.find((u) => u.id === rule.id)?.patch.motion?.entrance, "drawStroke");
  assert.equal(strokePatches.find((u) => u.id === title.id)?.patch.motion?.entrance, "fade");

  // Escalonar ordena por lectura (y) y asigna step 0, 1.
  const staggered = buildSelectionMotionPatches([rule, title], { kind: "stagger" });
  assert.equal(staggered[0].id, title.id);
  assert.equal(staggered[0].patch.motion?.step, undefined);
  assert.equal(staggered[1].id, rule.id);
  assert.equal(staggered[1].patch.motion?.step, 1);

  // `sharedSelectionMotion` refleja coincidencia exacta o cadena vacía cuando las capas difieren.
  const aFade = layer("text", "A", { text: "A", motion: { entrance: "fadeUp", exit: "fade" } });
  const bFade = layer("text", "B", { text: "B", motion: { entrance: "fadeUp", exit: "fadeDown" } });
  assert.deepEqual(sharedSelectionMotion([aFade, bFade]), {
    entrance: "fadeUp", exit: "", idle: "none", hasAnyMotion: true,
  });

  // `planDocumentChoreography` deshabilita si solo hay fondo/bloqueadas y activa limpiar solo si hay animadas.
  assert.equal(planDocumentChoreography([bg, locked]).canApply, false);
  assert.equal(planDocumentChoreography([bg, title]).canApply, true);
  assert.equal(planDocumentChoreography([bg, title]).canClear, false);
  assert.equal(planDocumentChoreography([bg, aFade]).canClear, true);
});

test("planSmartBgAction gobierna disponibilidad, progreso, cancelación y avisos de caché", () => {
  // Sin imagen cargada o comparando con el original, no permite ejecutar recorte con IA.
  assert.equal(
    planSmartBgAction({
      hasImage: false, applying: false, running: false, comparing: false,
      cacheStatus: null, progress: null, quality: "auto",
    }).canRun,
    false,
  );
  assert.equal(
    planSmartBgAction({
      hasImage: true, applying: false, running: false, comparing: true,
      cacheStatus: null, progress: null, quality: "auto",
    }).canRun,
    false,
  );

  // Listo con modelo pendiente de descarga: habilita ejecución y muestra pista de tamaño.
  const ready = planSmartBgAction({
    hasImage: true, applying: false, running: false, comparing: false,
    cacheStatus: {
      profileId: "compact", label: "Compacto (44 MB)", approxBytes: 44_315_205,
      cached: false, hasWebGpu: false, isMobile: true,
    },
    progress: null, quality: "auto",
  });
  assert.equal(ready.canRun, true);
  assert.equal(ready.canCancel, false);
  assert.match(ready.cacheHint, /42 MB.*móvil/);

  // Durante la descarga: bloquea el botón y el selector, activa Cancelar y expone el porcentaje real.
  const downloading = planSmartBgAction({
    hasImage: true, applying: false, running: true, comparing: false,
    cacheStatus: null,
    progress: {
      phase: "downloading", percent: 45, loadedBytes: 20_000_000,
      totalBytes: 44_315_205, profileId: "compact",
    },
    quality: "fast",
  });
  assert.equal(downloading.canRun, false);
  assert.equal(downloading.canCancel, true);
  assert.equal(downloading.disableQuality, true);
  assert.equal(downloading.progressPercent, 45);
  assert.match(downloading.statusText, /45 %/);

  // Resumen de resultado advierte si la silueta quedó vacía y confirma cuando salió bien.
  const okSummary = describeSmartBgResult({
    alpha: new Uint8ClampedArray([0, 255]), width: 2, height: 1,
    profileId: "compact", provider: "webgpu", fromCache: true, durationMs: 1200,
    quality: { foregroundRatio: 0.5, isEmpty: false, isFull: false },
  });
  assert.equal(okSummary.isWarning, false);
  assert.match(okSummary.message, /1\.2 s.*WebGPU/);

  const emptySummary = describeSmartBgResult({
    alpha: new Uint8ClampedArray([0, 0]), width: 2, height: 1,
    profileId: "compact", provider: "wasm", fromCache: false, durationMs: 3200,
    quality: { foregroundRatio: 0, isEmpty: true, isFull: false },
  });
  assert.equal(emptySummary.isWarning, true);
  assert.match(emptySummary.message, /Ctrl\+Z/);
});
