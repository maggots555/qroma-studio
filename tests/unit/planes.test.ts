import assert from "node:assert/strict";
import { test } from "node:test";
import { blank } from "../../src/editor/model";
import { canvasLeaveKind } from "../../src/editor/unsavedLeave";
import { planStartup } from "../../src/editor/startupPlan";
import {
  baseWaitingConfirm, canSendNow, composerSendBlocked, planBoundOpen,
} from "../../src/editor/pendingResultPlan";
import { planChatOpen } from "../../src/editor/openConversation";
import { duplicateAsNextSlide, nextSlideName } from "../../src/editor/seriesPlan";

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
});
