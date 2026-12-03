import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  LayoutGrid,
  Download,
  Eye,
  CloudCheck,
  CloudUpload,
  CloudAlert,
  SlidersHorizontal,
  X,
  MessagesSquare,
} from "lucide-react";
import {
  blank,
  resizeCanvas,
  canAdjustPiecePhoto,
  canEditCanvasText,
  canTransformLayer,
  copyPiece,
  copyTemplate,
  layer,
  uid,
  type TemplateDocument,
  type LayerData,
  type LayerGroup,
} from "./model";
import { presets } from "./presets";
import {
  documents,
  share,
  storePhoto,
  stageImport,
} from "./storage";
import { loadCanvasFonts } from "./fonts";
import { publicUrl } from "./publicUrl";
import { exportPNG } from "./Scene";
import { Inspector, PieceInspector, pieceFieldId } from "./Inspector";
import { AiChat } from "./AiChat";
import { AiDraftActions } from "./AiDraftActions";
import { EditorMode } from "./EditorMode";
import type { CanvasSnapshot, RetainedCanvas } from "./aiWork";
import {
  conversationIdForDocument, editorWasClosed, ensureLocalConversation, readChat, readLocalScratch,
  rememberedScratch, rememberEditorClosed, rememberOpen, rememberScratch, removeChat, writeLocalScratch,
} from "./chatHistory";
import { planChatOpen } from "./openConversation";
import { planStartup } from "./startupPlan";
import {
  LayersPanel,
  PanelSwitcher,
  layerToolNames,
  type LayerTool,
  type MobilePanel,
} from "./LayerPanels";
import { EditorRail } from "./EditorRail";
import { diagonalDesignOf } from "./diagonals";
import { Library, type LibraryView } from "./Library";
import { Conversations } from "./Conversations";
import { graphicGalleryPlacement, type GalleryStyle } from "./graphicGalleryOptions";
import { connectorIsAttached, patchConnectorStyle, updateConnectorReferences } from "./connectors";
import { useDiscardDraft } from "./useDiscardDraft";
import { canvasLeaveKind } from "./unsavedLeave";
import { revertCanvasToConfirmed, useUnsavedLeave } from "./useUnsavedLeave";
import { useScratchDraft } from "./useScratchDraft";
import { usePublishTemplate } from "./usePublishTemplate";
import { type DocumentArchiveAction } from "./documentArchive";
import { useCanvasZoom } from "./useCanvasZoom";
import { arrangeLayerPositions, layerSelectionBounds, type LayerLayoutAction, type LayerPosition } from "./layerLayout";
import {
  canGroupLayers, captureLayerGroup, createLayerGroup, groupAsTemplate, insertGroupBlock,
  removeLayerFromDocument, renameLayerGroup, selectedLayerGroup, transformLayerGroup, ungroupLayers,
  type GroupBlock, type GroupPlacement,
} from "./layerGroups";
import { GroupInspector, GroupList } from "./GroupPanels";
import { safeAreaForDocument } from "./safeArea";
import { brandColorTargets, brandKitLayer, type BrandKitPick } from "./brandKit";

import { EditorWorkspace } from "./EditorWorkspace";
import { EditorDialogs, type EditorDialog } from "./EditorDialogs";

const starters = presets();
/** Al abrir un diseño, elige la primera foto o, si falta, la capa superior. */
const defaultSelection = (d: TemplateDocument) =>
  [d.layers.find((l) => l.kind === "photo")?.id ?? d.layers.at(-1)?.id].filter((id) => id !== undefined);

type GroupAction = { kind: "create" | "copy" | "paste" | "export" | "ungroup" }
  | { kind: "rename"; name: string }
  | { kind: "transform"; placement: GroupPlacement };

/**
 * Coordina el documento abierto, su historial y el guardado local en IndexedDB.
 * En una plantilla se editan todas las capas; al crear una pieza,
 * el editor presenta solo los campos que la plantilla dejó editables.
 * Las fotos autorizadas se pueden ajustar desde esos campos y encuadrar con Mayús en el lienzo.
 * Reconoce los formatos estándar para mostrar márgenes de seguridad como ayuda visual.
 * Muestra la galería al terminar la bienvenida y deja listo el último documento para abrirlo desde Editor.
 */
export default function Editor() {
  const [doc, setDoc] = useState(starters[0]),
    current = useRef(doc);
  const canvasRevision = useRef(0), aiLock = useRef(false);
  // Deshacer recupera objetos anteriores. Cada objeto conserva su versión de contenido sin retener copias extra.
  const canvasContents = useRef(new WeakMap<TemplateDocument, number>());
  // El editor conserva la referencia del chat aunque el panel de IA se cierre al volver a A mano.
  const retainedCanvas = useRef<RetainedCanvas | null>(null);
  const [initialAiChat, setInitialAiChat] = useState<string | null>(null);
  const [chatRestore, setChatRestore] = useState(0);
  const [items, setItems] = useState(starters),
    [archived, setArchived] = useState<TemplateDocument[]>([]),
    [catalogBusy, setCatalogBusy] = useState(false),
    [workspace, setWorkspace] = useState<"home" | "library" | "editor" | "conversations">("home"),
    [libraryView, setLibraryView] = useState<LibraryView>("gallery"),
    [libraryHome, setLibraryHome] = useState(0),
    [selection, select] = useState(defaultSelection(doc)),
    [handles, setHandles] = useState(false);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const openListedChat = useRef<((id: string) => void) | null>(null);
  const creatingLock = useRef(false);
  const scratchId = useRef<string | null>(null);
  const scratchChatId = useRef<string | null>(null);
  const [scratchChat, setScratchChat] = useState<string | null>(null);
  // La muestra inicial no cuenta como anuncio abierto. Descartar deja esta marca para el recargo.
  const [editorClosed, setEditorClosed] = useState(editorWasClosed);

  const registerListedChat = useRef((open: ((id: string) => void) | null) => {
    openListedChat.current = open;
  }).current;
  const inEditor = workspace === "editor";
  const showingLibrary = workspace === "home" || workspace === "library";
  const showingConversations = workspace === "conversations";
  const [dialog, setDialog] = useState<EditorDialog>(""),
    [mobilePanel, setMobilePanel] = useState<MobilePanel>("inspector"),
    [aiMode, setAiMode] = useState(false),
    [aiWorking, setAiWorking] = useState(false),
    [aiPhase, setAiPhase] = useState(""),
    [pieceLayers, showPieceLayers] = useState(false);
  const [status, setStatus] = useState("Abriendo…"),
    [startup, setStartup] = useState<"loading" | "ready" | "failed">("loading"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  // Si falla el arranque, se muestra el aviso del editor y el guardado sigue deshabilitado.
  const ready = startup === "ready";
  const [grid, setGrid] = useState(true),
    [showSafeArea, setShowSafeArea] = useState(true),
    [snapGuides, setSnapGuides] = useState(true),
    [hand, setHand] = useState(false);
  const zoom = useCanvasZoom(doc.width, doc.height, inEditor);
  const { fitCanvas, stepZoom } = zoom;
  const [exporting, setExporting] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [groupClipboard, setGroupClipboard] = useState<GroupBlock | null>(null);
  const studio = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null),
    fileImport = useRef<HTMLInputElement>(null),
    target = useRef<{ doc: string; layer: string } | null>(null),
    uploads = useRef(new Map<string, File>());
  const past = useRef<TemplateDocument[]>([]),
    future = useRef<TemplateDocument[]>([]),
    revisions = useRef(new Map<string, number>()),
    latest = useRef(new Map<string, TemplateDocument>()),
    confirmed = useRef(new Map<string, TemplateDocument>()),
    queue = useRef(Promise.resolve()),
    pending = useRef(0),
    failed = useRef(new Set<string>()),
    creatingFromTemplate = useRef(false),
    changingDocument = useRef<string | null>(null),
    inactiveDocuments = useRef(new Set<string>());
  // Publicar guarda el borrador local en la biblioteca. El aviso de salir reutiliza esta misma función.
  const { publishTemplate, saveScratch } = usePublishTemplate({
    scratchId: () => scratchId.current,
    scratchChatId: () => scratchChatId.current,
    locked: () => creatingLock.current,
    claim: () => { creatingLock.current = true; },
    release: () => { creatingLock.current = false; },
    saveCanvas: async () => Boolean(await save(current.current)),
    clearScratchFile: (chatId) => writeLocalScratch(chatId, null),
    forgetScratch: () => {
      rememberScratch(null);
      scratchId.current = null;
      scratchChatId.current = null;
      setScratchChat(null);
    },
    notice: setNotice,
    report,
  });
  // El aviso confirma antes de borrar un borrador local. El mismo descarte se usa al salir sin guardar.
  const { requestDiscard, discardScratch, dialog: discardDialog } = useDiscardDraft({
    locked: () => creatingLock.current,
    claim: () => { creatingLock.current = true; },
    release: () => { creatingLock.current = false; },
    scratchChat: () => scratchChat,
    scratchId: () => scratchId.current,
    clearScratchId: () => { scratchId.current = null; },
    inLibrary: (id) => latest.current.has(id),
    removeChat,
    forgetScratch: () => {
      scratchId.current = null;
      scratchChatId.current = null;
      setScratchChat(null);
      rememberScratch(null);
    },
    enterManual,
    closeEditor,
    showLibrary: () => showLibrary(true),
    notice: setNotice,
    report,
  });
  // Pregunta solo si el cambio todavía no está en la biblioteca local. El menú elegido espera esa respuesta.
  const { requestLeave, dialog: unsavedLeaveDialog } = useUnsavedLeave({
    blocked: () => creatingLock.current || catalogBusy || aiLock.current,
    settle: async () => {
      await waitForSaves();
    },
    kind: () => canvasLeaveKind({
      editorOpen: !editorClosed,
      canvas: current.current,
      inLibrary: (id) => latest.current.has(id),
      scratchId: scratchId.current,
      failed: failed.current.has(current.current.id),
      saved: confirmed.current.get(current.current.id),
    }),
    saveScratch,
    retrySave: async () => Boolean(await save(current.current, false)),
    discardScratch: () => discardScratch(false),
    revert: () => revertCanvasToConfirmed({
      saved: confirmed.current.get(current.current.id),
      clearFailed: (id) => { failed.current.delete(id); },
      remember,
      showSaved: (document) => display(document, false),
      clearHistory: () => {
        past.current = [];
        future.current = [];
      },
    }),
  });
  // El borrador no entra a la biblioteca. Este viaje solo lo abre; guardar y descartar siguen en el editor.
  const { beginScratch } = useScratchDraft({
    allowed: () => ready && !catalogBusy,
    locked: () => creatingLock.current,
    claim: () => { creatingLock.current = true; },
    release: () => { creatingLock.current = false; },
    requestLeave,
    closeDialog: () => setDialog(""),
    enterManual,
    markScratch: (id) => { scratchId.current = id; },
    clearScratchChat: () => setScratchChat(null),
    open,
    openLocal: (document) => ensureLocalConversation(document.id, document.name),
    stillOpen: (id) => current.current.id === id,
    rememberChat: (id) => {
      rememberOpen(id);
      setInitialAiChat(id);
    },
    bindLocal: (chatId, documentId) => {
      scratchId.current = documentId;
      scratchChatId.current = chatId;
      setScratchChat(chatId);
      rememberScratch(chatId);
    },
    writeLocal: (chatId) => writeLocalScratch(chatId, current.current),
    armChat: () => {
      setAiMode(true);
      setMobilePanel("inspector");
      setChatRestore((count) => count + 1);
    },
    forget: () => {
      scratchId.current = null;
      scratchChatId.current = null;
      setScratchChat(null);
      rememberScratch(null);
    },
    report,
  });
  const selectedLayers = doc.layers.filter((layer) => selection.includes(layer.id)),
    selected = selectedLayers.length === 1 ? selectedLayers[0] : undefined,
    piece = doc.type === "piece",
    // El Editor solo abre una plantilla elegida o el borrador vivo. La muestra inicial no cuenta si se descartó.
    inLibrary = items.some((item) => item.id === doc.id),
    liveScratch = Boolean(scratchChat) && scratchId.current === doc.id,
    canOpenEditor = !editorClosed && !inactiveDocuments.current.has(doc.id)
      && (inLibrary || liveScratch),
    canSelectCanvas = !piece || doc.layers.some(canAdjustPiecePhoto);
  const safeArea = safeAreaForDocument(doc);
  // El gesto requiere una sola foto visible y seleccionada. Respeta el bloqueo de Diseño y el permiso de Producción.
  const photoCropTarget = ready && !aiWorking && !hand && !dialog && selected?.kind === "photo" &&
    selected.visible && selected.assetId && canTransformLayer(selected, doc.type) ? selected : undefined;
  const savedGroup = piece ? undefined : selectedLayerGroup(doc, selection);
  const groupBounds = savedGroup ? layerSelectionBounds(selectedLayers, doc.layers) : null;
  // Un grupo se arrastra completo. Si hay una capa oculta o bloqueada, el inspector conserva la selección.
  const canDragGroup = !savedGroup || selectedLayers.every((item) => item.visible && !item.locked);
  /** Alterna la biblioteca y el documento. La primera visita al editor habilita la recuperación del chat. */
  function showLibrary(show: boolean) {
    // El inicio espera la primera entrada al editor para que un chat recuperado no tome el frente.
    setWorkspace((previous) => show ? (previous === "home" ? "home" : "library") : "editor");
  }

  /** Usa el logo para volver a Plantillas y limpiar los filtros sin recargar el documento ni el chat. */
  function goHome(event: MouseEvent<HTMLAnchorElement>) {
    // Los clics con modificadores conservan el comportamiento del enlace, como abrir otra pestaña.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void requestLeave(() => {
      setLibraryView("gallery");
      setLibraryHome((previous) => previous + 1);
      showLibrary(true);
    });
  }

  /** Convierte el error recibido en un mensaje que se muestra en el editor. */
  function report(e: unknown) {
    setError(e instanceof Error ? e.message : String(e));
  }
  /** Actualiza la entrada del catálogo y conserva la versión más reciente para crear piezas o copias. */
  function remember(d: TemplateDocument) {
    latest.current.set(d.id, d);
    setItems((old) =>
      old.some((it) => it.id === d.id)
        ? old.map((it) => (it.id === d.id ? d : it))
        : [d, ...old],
    );
  }
  /** Sincroniza el documento. Separa la revisión de trabajo de la versión que se puede recuperar con Deshacer. */
  function display(d: TemplateDocument, contentChanged = true) {
    const contents = canvasContents.current;
    if (contentChanged) {
      // Un cambio invalida las tareas pendientes. Deshacer o Rehacer puede recuperar un contenido ya registrado.
      canvasRevision.current++;
      if (!contents.has(d)) contents.set(d, canvasRevision.current);
    } else {
      // La respuesta del guardado renueva la revisión de la base de datos y conserva el contenido vigente.
      contents.set(d, contents.get(current.current) ?? 0);
    }
    current.current = d;
    setDoc(d);
    select((previous) => {
      // Una selección temporal contiene capas que se pueden mover. Un grupo guardado incluye todos sus miembros.
      if (previous.length <= 1 || (d.type === "template" && selectedLayerGroup(d, previous))) return previous;
      const movable = new Set(d.layers.filter((layer) => layer.visible && canTransformLayer(layer, d.type)).map((layer) => layer.id));
      const next = previous.filter((id) => movable.has(id));
      return next.length === previous.length ? previous : next;
    });
  }
  /** Toma el documento vigente con las versiones que protegen los trabajos y detectan retoques. */
  function getCanvasSnapshot(): CanvasSnapshot {
    const doc = current.current;
    return { doc, revision: canvasRevision.current, contentRevision: canvasContents.current.get(doc) ?? 0 };
  }
  /** Mantiene visible Cancelar durante la espera y deja el chat como única acción disponible. */
  function setAiLock(active: boolean) {
    aiLock.current = active;
    setAiWorking(active);
    // El panel del chat contiene la única acción que debe seguir disponible durante la espera.
    if (active) setMobilePanel("inspector");
    else setAiPhase("");
  }
  /**
   * Activa el chat del anuncio abierto.
   * No sale de la biblioteca ni crea un lienzo: si no hay anuncio, solo avisa.
   */
  function enterAi() {
    if (workspaceRef.current !== "editor") {
      setNotice("Abre un anuncio para conversar. El chat no crea un lienzo nuevo.");
      return;
    }
    if (current.current.type !== "template") {
      setNotice("El chat queda para las plantillas. Esta pieza se ajusta a mano.");
      return;
    }
    if (aiMode) {
      setMobilePanel("inspector");
      return;
    }
    void bindChat(current.current);
  }

  /** Muestra los controles para mover. No cierra la conversación ni cambia de pantalla. */
  function enterManual() {
    setAiMode(false);
    setMobilePanel("inspector");
  }

  /** Prepara el id del chat local de esta plantilla y vuelve a montar el panel con ese hilo. */
  async function bindChat(doc: TemplateDocument) {
    try {
      const id = await ensureLocalConversation(doc.id, doc.name);
      if (!id || workspaceRef.current !== "editor" || current.current.id !== doc.id) return;
      rememberOpen(id);
      setInitialAiChat(id);
      setAiMode(true);
      setMobilePanel("inspector");
      setChatRestore((count) => count + 1);
    } catch (err) {
      if (current.current.id === doc.id) {
        setAiMode(false);
        report(err);
      }
    }
  }

  /** Abre un documento a mano. Una plantilla deja su conversación local lista sin encender el chat. */
  function openManual(next: TemplateDocument) {
    enterManual();
    open(next);
    if (next.type === "template") void ensureLocalConversation(next.id, next.name).catch(() => {});
  }

  /** Abre un documento elegido desde la biblioteca tras confirmar si hay cambios sin guardar. */
  function openFromLibrary(next: TemplateDocument) {
    // Abrir el mismo anuncio no es salir. Otro anuncio espera a que este cambio esté guardado.
    if (next.id !== current.current.id) {
      void requestLeave(() => openManual(next));
      return;
    }
    openManual(next);
  }

  /** Aplica el diseño generado por la IA sobre el documento abierto conservando su identidad. */
  function openAiDesign(next: TemplateDocument) {
    const target = current.current;
    // El resultado se escribe en el anuncio abierto. No se inventa otro documento.
    if (target.type !== "template") return;
    edit({ ...next, id: target.id, revision: target.revision }, true);
  }

  /** Cambia el formato del borrador conservando sus capas y la identidad de la plantilla. */
  function changeChatSize(width: number, height: number) {
    const active = current.current;
    if (active.width === width && active.height === height) return;
    if (active.type !== "template") return;
    edit(resizeCanvas(active, width, height));
  }

  /**
   * Abre una conversación desde su menú.
   * Si hay cambios pendientes, pide confirmación antes de cambiar de anuncio.
   */
  function openListedConversation(id: string) {
    void requestLeave(() => { void openConversationManually(id); });
  }

  /** Abre la plantilla ligada a un chat local. No crea un lienzo ni enciende IA. */
  async function openConversationManually(id: string) {
    try {
      const row = await readChat(id);
      if (!row) {
        setNotice("No se encontró la conversación.");
        return;
      }
      const libraryIds = new Set(items.map((item) => item.id));
      const plan = planChatOpen(row, libraryIds, scratchId.current);
      rememberOpen(id);
      setInitialAiChat(id);
      enterManual();
      if (plan.kind === "current") {
        showLibrary(false);
        return;
      }
      if (plan.kind === "library") {
        const linked = latest.current.get(plan.documentId) ?? items.find((item) => item.id === plan.documentId);
        if (linked?.type === "template") {
          openManual(linked);
          return;
        }
      }
      setNotice("Esta conversación no tiene una plantilla ligada. Puedes ver sus miniaturas, pero no abre un lienzo nuevo.");
    } catch (err) {
      report(err);
    }
  }

  /** Quita el chat local de una plantilla eliminada para que no quede una conversación sin anuncio. */
  async function forgetTemplateConversation(id: string) {
    try {
      const chatId = await conversationIdForDocument(id);
      if (chatId) await removeChat(chatId);
    } catch (err) {
      report(err);
    }
  }

  /** Deja el Editor apagado. Un recargo no debe elegir una muestra solo porque ya no hay borrador. */
  function closeEditor() {
    rememberEditorClosed(true);
    setEditorClosed(true);
    try { localStorage.removeItem("qroma-current"); } catch { /* El Editor igual queda cerrado. */ }
  }

  /** Prepara un diseño y reinicia su historial, selección y zoom. La carga inicial conserva la galería al frente. */
  function open(d: TemplateDocument, revealEditor = true) {
    rememberEditorClosed(false);
    setEditorClosed(false);
    display(d);
    select(defaultSelection(d));
    setHandles(false);
    fitCanvas();
    setHand(false);
    setMobilePanel("inspector");
    showPieceLayers(false);
    past.current = [];
    future.current = [];
    if (revealEditor) showLibrary(false);
    setDialog("");
    try {
      localStorage.setItem("qroma-current", d.id);
    } catch {
      /* El editor puede abrir el diseño aunque el navegador impida recordar su clave. */
    }
  }
  /** Prepara las fuentes y la galería. planStartup elige si abre un borrador, el último diseño o nada. */
  function startEditor() {
    let alive = true;
    const fontsPromise = loadCanvasFonts().then(
      () => true,
      (e: unknown) => {
        if (alive) report(e);
        return false;
      },
    );
    documents
      .list()
      .then(async ({ items: saved, archived: storedArchive, deleted, skipped }) => {
        const fontsOk = await fontsPromise;
        if (!alive) return;
        setFontsReady(fontsOk);
        // Una plantilla de muestra puede haberse archivado o eliminado desde esta instalación.
        const removed = new Set(deleted);
        inactiveDocuments.current = new Set([...deleted, ...storedArchive.map((item) => item.id)]);
        const catalog = [
          ...saved.filter((item) => !inactiveDocuments.current.has(item.id)),
          ...starters.filter(
            (p) => !inactiveDocuments.current.has(p.id) && !saved.some((d) => d.id === p.id),
          ),
        ];
        saved.forEach((d) => {
          revisions.current.set(d.id, d.revision);
          latest.current.set(d.id, d);
        });
        setItems(catalog);
        setArchived(storedArchive.filter((item) => !removed.has(item.id)));
        // La biblioteca recién leída es la versión confirmada. Un cambio posterior se compara contra esta copia.
        catalog.forEach((item) => confirmed.current.set(item.id, item));
        let last: string | null = null;
        try {
          last = localStorage.getItem("qroma-current");
        } catch {
          // La biblioteca también funciona cuando el navegador impide leer la última selección.
        }
        const initial =
          catalog.find((d) => d.id === last) ??
          catalog.find((d) => d.id === starters[0].id) ??
          catalog[0];
        const scratchChatRemembered = rememberedScratch();
        const scratchDocument = scratchChatRemembered ? await readLocalScratch(scratchChatRemembered) : null;
        const scratchOutside = Boolean(scratchDocument && !catalog.some((item) => item.id === scratchDocument.id));
        if (!alive) return;
        const step = planStartup({
          scratchOutsideLibrary: scratchOutside,
          editorClosed: editorWasClosed(),
          hasInitial: Boolean(initial),
        });
        if (step === "scratch" && scratchDocument && scratchChatRemembered) {
          scratchId.current = scratchDocument.id;
          scratchChatId.current = scratchChatRemembered;
          setScratchChat(scratchChatRemembered);
          setInitialAiChat(scratchChatRemembered);
          open(scratchDocument, true);
          setStatus("Guardado local");
          setStartup("ready");
          return;
        }
        if (step === "last" && initial) open(initial, false);
        setStatus("Guardado local");
        setStartup("ready");
        if (skipped) report(`La biblioteca contiene ${skipped} documento(s) que Qroma no pudo abrir. Sus datos siguen guardados.`);
      })
      .catch((e) => {
        if (alive) {
          report(e);
          setStatus("Almacenamiento no disponible");
          setStartup("failed");
        }
      });
    return () => {
      alive = false;
    };
  }
  useEffect(startEditor, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    /** Pide al navegador confirmar la salida cuando quedan escrituras pendientes o fallidas. */
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || failed.current.size) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  /**
   * Pone el documento en la cola de guardado local y devuelve la versión confirmada, o null si falló.
   * Cada escritura usa la última revisión confirmada para ese documento.
   */
  function save(d: TemplateDocument, optimistic = true) {
    if (!ready) return Promise.resolve(null);
    if (optimistic) remember(d);
    setStatus("Guardando…");
    pending.current++;
    const result = queue.current.then(async () => {
      try {
        const saved = await documents.save({
          ...d,
          revision: revisions.current.get(d.id) ?? d.revision,
        });
        failed.current.delete(d.id);
        revisions.current.set(d.id, saved.revision);
        // Esta es la versión que la biblioteca ya aceptó. Sirve para saber si salir debe preguntar.
        confirmed.current.set(saved.id, saved);
        // La respuesta puede llegar después de otra edición. Solo refrescamos la copia que sigue vigente.
        if (!optimistic || latest.current.get(d.id) === d) remember(saved);
        if (current.current === d) {
          display(saved, false);
        }
        return saved;
      } catch (e) {
        if (optimistic) failed.current.add(d.id);
        report(e);
        return null;
      } finally {
        pending.current--;
        if (!pending.current)
          setStatus(failed.current.size ? "Cambios sin guardar" : "Guardado local");
      }
    });
    queue.current = result.then(() => {});
    return result;
  }
  /**
   * Muestra el cambio, registra Deshacer y guarda en IndexedDB o en el borrador local abierto.
   */
  function edit(next: TemplateDocument, history = true) {
    // Una carga de imagen que termina mientras se archiva no debe volver a poner el documento en el catálogo.
    if (!ready || changingDocument.current === next.id || inactiveDocuments.current.has(next.id)) return;
    if (history) {
      past.current = [...past.current.slice(-59), current.current];
      future.current = [];
    }
    display(next);
    if (scratchId.current === next.id && !latest.current.has(next.id)) {
      // El borrador nuevo vive en el chat local hasta que la persona pulse Guardar plantilla.
      if (scratchChatId.current) void writeLocalScratch(scratchChatId.current, next);
      return;
    }
    void save(next);
  }
  /** Aplica los cambios a la capa y conserva los extremos de conectores si su referencia cambia de tipo. */
  function patch(id: string, p: Partial<LayerData>) {
    const d = current.current;
    const item = d.layers.find((l) => l.id === id);
    if (!item) return;
    // Elegir otro recurso cancela la carga anterior para que su respuesta no reemplace la última elección.
    if (Object.hasOwn(p, "assetId")) uploads.current.delete(d.id + "/" + id);
    edit({
      ...d,
      layers: updateConnectorReferences(d.layers, item, patchConnectorStyle(item, p)),
    });
  }
  /** Guarda un borrador del lienzo si la capa sigue disponible y su texto original sigue vigente. */
  function editCanvasText(id: string, original: string, text: string) {
    const active = current.current;
    if (active.id !== doc.id || text === original) return;
    const item = active.layers.find((layer) => layer.id === id);
    // Comprueba el permiso al confirmar para evitar aplicar un borrador a una capa que cambió mientras se editaba.
    if (item?.text === original && canEditCanvasText(item, active.type)) patch(id, { text });
  }
  /** Guarda las posiciones juntas. Devuelve false si alguna capa dejó de admitir el movimiento. */
  function moveLayers(positions: readonly LayerPosition[]) {
    const active = current.current;
    if (!ready || active.id !== doc.id || changingDocument.current === active.id || inactiveDocuments.current.has(active.id)) return false;
    const updates = new Map(positions.map((position) => [position.id, position]));
    const affected = active.layers.filter((layer) => updates.has(layer.id));
    // Si cambia un permiso o desaparece una capa, se descarta el movimiento completo para conservar el grupo.
    if (affected.length !== updates.size || (affected.length > 1 && active.type !== "template") ||
      affected.some((layer) => !layer.visible || !canTransformLayer(layer, active.type))) return false;

    // La edición y el historial reciben una sola versión con todas las coordenadas nuevas.
    const layers = active.layers.map((layer) => {
      const position = updates.get(layer.id);
      return position && (position.x !== layer.x || position.y !== layer.y)
        ? { ...layer, x: position.x, y: position.y }
        : layer;
    });
    if (layers.some((layer, index) => layer !== active.layers[index])) edit({ ...active, layers });
    return true;
  }
  /** Calcula y guarda la alineación o distribución de las capas seleccionadas de una plantilla. */
  function arrangeSelection(action: LayerLayoutAction) {
    const active = current.current;
    if (active.type !== "template") return;
    const layers = active.layers.filter((layer) => selection.includes(layer.id));
    // El conector seguirá a su referencia aunque se alinee una capa por separado.
    if (layers.some(connectorIsAttached)) {
      setNotice("Alinea las capas de referencia o libera los extremos del conector.");
      return;
    }
    moveLayers(arrangeLayerPositions(layers, action));
  }
  /** Selecciona todas las capas de un grupo y muestra su inspector en pantallas angostas. */
  function pickGroup(group: LayerGroup) {
    select(group.layerIds);
    setHandles(true);
    setHand(false);
    setMobilePanel("inspector");
  }
  /** Ejecuta una acción de Diseño sobre la plantilla actual usando el mismo historial de las capas. */
  async function groupAction(action: GroupAction) {
    const active = current.current;
    if (!ready || active.id !== doc.id || active.type !== "template") return;
    try {
      // Pegar conserva una copia tomada al pulsar Copiar, incluso después de abrir otro anuncio.
      if (action.kind === "create" || action.kind === "paste") {
        if (action.kind === "paste" && !groupClipboard) return;
        const result = action.kind === "create"
          ? createLayerGroup(active, selection, "Grupo")
          : insertGroupBlock(active, groupClipboard!);
        edit(result.document);
        pickGroup(result.group);
        return;
      }
      const group = selectedLayerGroup(active, selection);
      if (!group) return;
      // Copiar y exportar leen el grupo. Solo las acciones de edición pasan al historial y al guardado.
      if (action.kind === "copy" || action.kind === "export") {
        const block = captureLayerGroup(active, group);
        if (action.kind === "export") {
          await share(groupAsTemplate(block));
          setNotice("Grupo descargado");
        } else {
          setGroupClipboard(block);
          setNotice("Grupo copiado. Puedes pegarlo en otra plantilla.");
        }
        return;
      }
      const next = action.kind === "transform" ? transformLayerGroup(active, group, action.placement)
        : action.kind === "rename" ? renameLayerGroup(active, group, action.name) : ungroupLayers(active, group);
      if (next !== active) edit(next);
    } catch (e) {
      report(e);
    }
  }
  /** Restaura el estado anterior y reserva el actual para poder rehacerlo. */
  function undo() {
    const prev = past.current.pop();
    if (prev) {
      future.current.push(current.current);
      edit(prev, false);
    }
  }
  /** Vuelve a aplicar un estado deshecho y lo guarda como documento actual. */
  function redo() {
    const next = future.current.pop();
    if (next) {
      past.current.push(current.current);
      edit(next, false);
    }
  }
  /** Selecciona una capa o cambia su pertenencia al grupo con Mayús en una plantilla. */
  function pick(id: string, extend = false) {
    const active = current.current;
    if (extend && active.type === "template" && id) {
      // El clic normal permite inspeccionar capas fijas. Mayús solo incorpora capas que se pueden mover juntas.
      const movable = new Set(active.layers.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id));
      if (!movable.has(id)) return;
      select((previous) => previous.includes(id)
        ? previous.filter((picked) => picked !== id)
        : [...previous.filter((picked) => movable.has(picked)), id]);
    } else {
      select(id ? [id] : []);
    }
    setHandles(true);
    setHand(false);
  }
  /** Lleva la selección de la lista a sus propiedades o al campo correspondiente de la pieza. */
  function pickFromList(id: string, extend: boolean) {
    pick(id, extend);
    // Durante una selección múltiple, conserva la lista visible para poder añadir otras capas.
    if (extend && !piece) return;
    setMobilePanel("inspector");
    // Espera a que el panel móvil esté visible antes de mover el foco.
    if (piece || window.matchMedia("(max-width: 680px)").matches) {
      const targetId = piece ? pieceFieldId(id) : "inspector-heading";
      requestAnimationFrame(() => document.getElementById(targetId)?.focus());
    }
  }
  /** Abre la galería elegida o inserta la capa, con la caja del catálogo cuando se eligió un gráfico. */
  function add(tool: LayerTool, graphic?: GalleryStyle) {
    // Los colores del Brand Kit pueden editar una capa existente aunque el documento ya tenga 200 capas.
    if (tool === "brandKit") {
      if (ready && !piece) setDialog("brandKit");
      return;
    }
    if (doc.layers.length >= 200) {
      setNotice("Se alcanzó el máximo de 200 capas.");
      return;
    }
    // La barra y el menú de capas abren la misma galería para acceder a todas las familias de gráficos.
    if (tool === "graphic" && !graphic) {
      setDialog("graphics");
      return;
    }
    const w = doc.width,
      h = doc.height,
      sz = Math.min(w, h);
    const kind = tool === "diagonals" ? "graphic" : tool;
    const l = layer(
      kind,
      kind === "photo" ? "Foto de producto" : layerToolNames[tool],
      {
        x: Math.round(w * 0.1),
        y: Math.round(h * 0.15),
        width: Math.max(1, Math.round(w * 0.58)),
        height: Math.max(
          30,
          Math.round(h * (kind === "photo" || kind === "logo" ? 0.5 : 0.16)),
        ),
        fontSize: Math.max(14, Math.round(sz * 0.065)),
        text:
          kind === "badge" ? "Oferta" : kind === "text" ? "Nuevo texto" : "",
        ink: kind === "badge" ? "#ffffff" : "#28242f",
        color: "#7d65bf",
        bold: true,
        align: kind === "badge" ? "center" : "left",
        editable:
          kind === "photo" || kind === "logo"
            ? ["asset", "crop"]
            : kind === "text" || kind === "badge"
              ? ["text"]
              : [],
        ...(graphic && graphicGalleryPlacement(graphic, w, h)),
      },
    );
    const layers = [...doc.layers];
    if (tool === "diagonals") {
      // Las bandas empiezan en la esquina del anuncio y se pueden mover o redimensionar.
      Object.assign(l, {
        x: 0, y: 0, width: w, height: h,
        style: "diagonalWide", color: "#0754ac",
      });
      // Coloca el adorno sobre el fondo y las diagonales existentes para dejar libre el contenido habitual.
      const below = layers.findLastIndex(
        (item) => item.kind === "background" || diagonalDesignOf(item),
      );
      layers.splice(below + 1, 0, l);
    } else if (kind === "background") {
      // Un fondo nuevo cubre el anterior. Se mantiene debajo de las capas de contenido.
      Object.assign(l, { x: 0, y: 0, width: w, height: h });
      const previous = layers.findLastIndex((item) => item.kind === "background");
      layers.splice(previous + 1, 0, l);
    } else {
      layers.push(l);
    }
    edit({ ...doc, layers });
    pick(l.id);
    setMobilePanel("inspector");
  }
  /** Inserta un recurso del Brand Kit local o aplica un color usando el mismo historial de edición. */
  function applyBrandKit(resource: BrandKitPick) {
    const active = current.current;
    if (!ready || active.type !== "template") return;
    setDialog("");
    if (resource.kind === "color" && resource.target !== "background") {
      // Comprueba el destino actual antes de cambiarlo, igual que en Propiedades.
      const item = active.layers.find((layer) => layer.id === selected?.id);
      if (item && brandColorTargets(item).some(({ id }) => id === resource.target)) {
        patch(item.id, { [resource.target]: resource.color.hex });
        setMobilePanel("inspector");
      }
      return;
    }
    if (active.layers.length >= 200) {
      setNotice("Se alcanzó el máximo de 200 capas.");
      return;
    }
    const item = brandKitLayer(resource, active);
    const layers = [...active.layers];
    // Un fondo queda sobre los fondos previos y debajo de las capas de contenido.
    const index = item.kind === "background" ? layers.findLastIndex(({ kind }) => kind === "background") + 1 : layers.length;
    layers.splice(index, 0, item);
    edit({ ...active, layers });
    pick(item.id);
    setMobilePanel("inspector");
  }
  /** Reordena, duplica o elimina la capa seleccionada de una plantilla si está desbloqueada. */
  function manipulate(action: "up" | "down" | "copy" | "delete") {
    if (!selected || piece || selected.locked) return;
    const arr = [...doc.layers],
      i = arr.findIndex((l) => l.id === selected.id);
    if (action === "delete") {
      // Una eliminación también retira la referencia del grupo en la misma edición.
      const next = removeLayerFromDocument(doc, selected.id);
      pick(next.layers.at(-1)?.id ?? "");
      edit(next);
      return;
    }
    if (action === "copy") {
      if (arr.length >= 200) {
        setNotice("Se alcanzó el máximo de 200 capas.");
        return;
      }
      const l = {
        ...selected,
        id: uid(),
        name: selected.name.slice(0, 152) + " · copia",
        x: selected.x + 12,
        y: selected.y + 12,
      };
      arr.splice(i + 1, 0, l);
      pick(l.id);
    }
    if (action === "up" || action === "down") {
      const j = i + (action === "up" ? 1 : -1);
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    edit({ ...doc, layers: arr });
  }
  /** Recuerda el documento y la capa de destino antes de abrir el selector de imágenes. */
  function choosePhoto(id: string) {
    target.current = { doc: current.current.id, layer: id };
    upload.current?.click();
  }
  /** Selecciona la foto que pidió la persona y abre el diálogo de retoque para esa capa. */
  function openRetouch(id: string) {
    pick(id);
    setDialog("retouch");
  }
  /** Espera a que se confirmen todas las escrituras pendientes, incluso si llega otra mientras espera. */
  async function waitForSaves() {
    let settled: Promise<void>;
    do {
      settled = queue.current;
      await settled;
    } while (settled !== queue.current);
  }

  /** Administra el archivo local de un documento y actualiza su tarjeta al terminar. */
  async function manageDocument(doc: TemplateDocument, command: DocumentArchiveAction) {
    if (!ready || changingDocument.current || creatingFromTemplate.current) {
      throw Error("Espera a que termine la operación actual e inténtalo de nuevo.");
    }
    const { id } = doc;
    const noun = doc.type === "piece" ? "Pieza" : "Plantilla";
    changingDocument.current = id;
    setCatalogBusy(true);
    setError("");
    try {
      await waitForSaves();
      let target = doc;
      if (command.action === "archive") {
        if (failed.current.has(id)) throw Error(`Guarda los cambios de la ${noun.toLowerCase()} antes de archivarla.`);
        target = latest.current.get(id) ?? doc;
        // Las muestras se guardan al usarlas por primera vez. Archivarlas también conserva su contenido.
        if (target.revision === 0) {
          const saved = await save(target, false);
          if (!saved) throw Error(`No se pudo guardar la ${noun.toLowerCase()} antes de archivarla.`);
          target = saved;
        }
      }
      const updated = await documents.manage(target, command);
      if (updated && command.action === "restore") {
        inactiveDocuments.current.delete(id);
        revisions.current.set(id, updated.revision);
        remember(updated);
        setNotice(`${noun} restaurada en la Biblioteca.`);
      } else {
        inactiveDocuments.current.add(id);
        latest.current.delete(id);
        revisions.current.delete(id);
        setItems((items) => items.filter((item) => item.id !== id));
        // Cancela la asociación eventual de una foto seleccionada antes de mover el documento al archivo.
        for (const key of uploads.current.keys()) {
          if (key.startsWith(id + "/")) uploads.current.delete(key);
        }
        setNotice(updated ? `${noun} archivada.` : `${noun} eliminada definitivamente.`);
        if (!updated && doc.type === "template") void forgetTemplateConversation(id);
      }
      setArchived((items) => updated && command.action === "archive"
        ? [updated, ...items.filter((item) => item.id !== id)] : items.filter((item) => item.id !== id));
      if (current.current.id === id) {
        past.current = [];
        future.current = [];
        if (updated) display(updated);
      }
    } finally {
      changingDocument.current = null;
      setCatalogBusy(false);
    }
  }
  /**
   * Crea una pieza vinculada a una revisión guardada de la plantilla.
   * Espera las escrituras pendientes y guarda primero las plantillas nuevas. Abre la copia
   * solo cuando su propio guardado termina, para que su origen coincida con el catálogo.
   */
  async function useTemplate(d: TemplateDocument) {
    if (!ready || creatingFromTemplate.current || changingDocument.current || inactiveDocuments.current.has(d.id)) return;
    creatingFromTemplate.current = true;
    try {
      await waitForSaves();
      if (failed.current.has(d.id))
        throw Error("Guarda la plantilla antes de crear una pieza.");
      let source = latest.current.get(d.id) ?? d;
      if (!source.revision) {
        const saved = await save(source);
        if (!saved) return;
        source = saved;
      }
      const next = copyPiece(source);
      const saved = await save(next, false);
      if (saved) openManual(saved);
    } catch (e) {
      report(e);
    } finally {
      creatingFromTemplate.current = false;
    }
  }
  /** Guarda una copia independiente de la plantilla activa y la abre cuando termina el guardado. */
  async function duplicateTemplate(d: TemplateDocument) {
    // El bloqueo evita duplicar dos veces con un doble clic rápido.
    if (d.type !== "template" || !ready || creatingFromTemplate.current ||
      changingDocument.current || inactiveDocuments.current.has(d.id)) return;
    creatingFromTemplate.current = true;
    setCatalogBusy(true);
    setError("");
    try {
      // Espera las ediciones pendientes para copiar la versión más reciente que se ve en la Biblioteca.
      await waitForSaves();
      const saved = await save(copyTemplate(latest.current.get(d.id) ?? d), false);
      if (saved) {
        openManual(saved);
        setNotice("Plantilla duplicada.");
      }
    } catch (e) {
      report(e);
    } finally {
      creatingFromTemplate.current = false;
      setCatalogBusy(false);
    }
  }
  /** Exporta el documento abierto en el momento del clic y muestra el resultado de la descarga o el error. */
  async function png() {
    if (exporting || !ready) return;
    setError("");
    setExporting(true);
    try {
      await exportPNG(current.current);
      setNotice("PNG descargado");
    } catch (e) {
      report(e);
    } finally {
      setExporting(false);
    }
  }
  useEffect(() => {
    /** Aplica los atajos de zoom, historial y capas mientras la pantalla de edición está disponible. */
    function keys(e: KeyboardEvent) {
      if (
        // Los atajos escuchan en toda la ventana. También deben esperar a que termine la bienvenida.
        studio.current?.closest("[inert]") ||
        aiLock.current ||
        dialog ||
        !inEditor ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      // El código identifica las teclas físicas del teclado numérico. Conserva las combinaciones del navegador.
      if (
        !e.defaultPrevented && !e.isComposing &&
        !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
        (e.code === "NumpadAdd" || e.code === "NumpadSubtract")
      ) {
        e.preventDefault();
        stepZoom(e.code === "NumpadAdd" ? 1 : -1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Escape" && selectedLayers.length > 1) {
        e.preventDefault();
        pick("");
      } else if (e.key === "Delete" && !piece && selected && !selected.locked) {
        e.preventDefault();
        manipulate("delete");
      } else if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) &&
        ((selectedLayers.length > 1 && canDragGroup) || (selected && canTransformLayer(selected, doc.type)))
      ) {
        e.preventDefault();
        // Aplica el mismo desplazamiento en píxeles del anuncio a todas las capas seleccionadas.
        const n = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0;
        const dy = e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0;
        if (selected) patch(selected.id, { x: selected.x + dx, y: selected.y + dy });
        else moveLayers(selectedLayers.map((layer) => ({ id: layer.id, x: layer.x + dx, y: layer.y + dy })));
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const saveWarning =
    status === "Cambios sin guardar" || status === "Almacenamiento no disponible";
  const SaveIcon = saveWarning ? CloudAlert : status === "Guardando…" ? CloudUpload : CloudCheck;
  return (
    <div
      className="studio"
      ref={studio}
      data-startup-complete={startup === "loading" ? undefined : ""}
    >
      <header className="top" inert={aiWorking}>
        <a
          className="brand"
          href={publicUrl("/")}
          onClick={goHome}
        >
          <img src={publicUrl("/qroma.svg")} alt="" />
          Qroma
        </a>
        <i className="divider" />
        <nav aria-label="Navegación principal">
          <button
            aria-current={inEditor ? "page" : undefined}
            disabled={!canOpenEditor || catalogBusy}
            className={inEditor ? "nav-active" : ""}
            onClick={() => showLibrary(false)}
          >
            <SlidersHorizontal />
            Editor
          </button>
          <button
            aria-current={showingLibrary ? "page" : undefined}
            className={showingLibrary ? "nav-active" : ""}
            onClick={() => void requestLeave(() => showLibrary(true))}
          >
            <LayoutGrid />
            Biblioteca
          </button>
          <button
            aria-current={showingConversations ? "page" : undefined}
            className={showingConversations ? "nav-active" : ""}
            onClick={() => void requestLeave(() => setWorkspace("conversations"))}
          >
            <MessagesSquare />
            Conversaciones
          </button>
        </nav>
        <EditorMode assisted={aiMode} onManual={enterManual} onAssisted={enterAi} />
        <span className={saveWarning ? "save-state save-warning" : "save-state"} role="status">
          <SaveIcon size={16} aria-hidden="true" />
          {status}
        </span>
        <div className="top-actions">
          {inEditor && (
            <>
              <button
                aria-label="Vista previa"
                className="preview-btn"
                onClick={() => setDialog("preview")}
              >
                <Eye />
                Vista previa
              </button>
              <button
                className="primary"
                onClick={png}
                disabled={exporting || !ready || !fontsReady}
              >
                <Download />
                Exportar PNG
              </button>
            </>
          )}
        </div>
      </header>
      {showingLibrary && (
        <Library
          key={libraryHome}
          items={items}
          archived={archived}
          busy={catalogBusy}
          view={libraryView}
          onViewChange={setLibraryView}
          onOpen={(next) => void openFromLibrary(next)}
          onUse={useTemplate}
          onDuplicate={duplicateTemplate}
          onCreate={() => setDialog("new")}
          onImport={() => fileImport.current?.click()}
          onManage={manageDocument}
          fontsReady={fontsReady}
        />
      )}
      {/* Tras entrar al editor, la biblioteca puede cubrir el chat sin desmontar su conversación ni su lienzo. */}
      {showingConversations && (
        <Conversations templates={items} busy={catalogBusy} activeChatId={initialAiChat}
          onOpenTemplate={(next) => void openFromLibrary(next)}
          onOpenChat={openListedConversation}
          onDeleted={(deletedId) => {
            if (initialAiChat === deletedId) setInitialAiChat(null);
          }} />
      )}
      {/* El chat sigue montado al salir del editor para no cortar una generación ni perder la confirmación. */}
      {(inEditor || aiWorking || (aiMode && workspace !== "home")) && (
        <>
          <main
            className={"desk" + (aiMode ? " desk-ai" : "") + (piece ? " desk-piece" : "") + (pieceLayers ? " show-piece-layers" : "")}
            hidden={!inEditor}
            data-mobile-panel={mobilePanel ?? "closed"}
          >
            <EditorRail
              hand={hand}
              piece={piece}
              canSelect={canSelectCanvas}
              busy={aiWorking}
              onSelect={() => {
                setHand(false);
                setHandles(true);
              }}
              onTogglePan={() => setHand(!hand)}
              onAdd={add}
              onHelp={() => setDialog("help")}
              onAbout={() => setDialog("about")}
            />

            <LayersPanel
              key={doc.id}
              disabled={aiWorking}
              layers={doc.layers}
              piece={piece}
              selection={selection}
              pick={pickFromList}
              patch={patch}
              add={add}
              manipulate={manipulate}
              groups={!piece && (
                <GroupList groups={doc.groups ?? []} active={savedGroup?.id}
                  canCreate={canGroupLayers(doc, selection)} clipboard={groupClipboard?.name}
                  onCreate={() => void groupAction({ kind: "create" })}
                  onPaste={() => void groupAction({ kind: "paste" })} onPick={pickGroup} />
              )}
            />
            <EditorWorkspace
              doc={doc} aiWorking={aiWorking} aiPhase={aiPhase}
              pieceLayers={pieceLayers} showPieceLayers={showPieceLayers}
              grid={grid} setGrid={setGrid} hand={hand} canSelectCanvas={canSelectCanvas}
              snapGuides={snapGuides} setSnapGuides={setSnapGuides} safeArea={safeArea}
              showSafeArea={showSafeArea} setShowSafeArea={setShowSafeArea}
              zoom={zoom}
              onLibrary={() => void requestLeave(() => showLibrary(true))}
              onRename={(name) => edit({ ...doc, name })}
              onShare={() => share(doc).catch(report)}
              canUndo={Boolean(past.current.length)} canRedo={Boolean(future.current.length)}
              undo={undo} redo={redo}
              scene={{
                // La selección y los gestos respetan el modo Mano, los grupos y el bloqueo de IA.
                selection: !aiWorking && handles && canDragGroup ? selection : undefined,
                photoCropTarget,
                onSelect: !aiWorking && canSelectCanvas && !hand ? pick : undefined,
                onChange: !aiWorking && canSelectCanvas && !hand ? patch : undefined,
                onMove: !aiWorking && canSelectCanvas && !hand ? moveLayers : undefined,
                onEditText: !aiWorking && !hand ? editCanvasText : undefined,
                fontsReady,
              }}
              draftActions={scratchChat && <AiDraftActions publishing={false} saved={false}
                disabled={!ready || aiWorking}
                canDiscard
                onPublish={() => void publishTemplate()}
                onDiscard={requestDiscard} />}
            />
            <PanelSwitcher
              active={mobilePanel}
              disabled={aiWorking}
              onChange={setMobilePanel}
              piece={piece}
              chat={aiMode}
            />
            {aiMode ? (
              <AiChat
                key={`${initialAiChat}:${chatRestore}`}
                doc={doc}
                initialChatId={initialAiChat}
                contentRevision={canvasContents.current.get(doc) ?? 0}
                onWorking={setAiLock}
                onPhase={setAiPhase}
                onManual={enterManual}
                keepCanvas
                onRegisterOpen={registerListedChat}
                onBlank={changeChatSize}
                onDocument={openAiDesign}
                getCanvasSnapshot={getCanvasSnapshot}
                retainedCanvas={retainedCanvas}
                hasHandEdits={() => past.current.length > 0}
              />
            ) : piece ? (
              <PieceInspector
                layers={doc.layers}
                patch={patch}
                upload={choosePhoto}
                retouch={openRetouch}
              />
            ) : (
              <Inspector
                item={selected}
                fontsReady={fontsReady}
                layers={doc.layers}
                group={selectedLayers.length > 1 ? { count: selectedLayers.length, arrange: arrangeSelection } : undefined}
                savedGroup={savedGroup && groupBounds ? {
                  id: savedGroup.id,
                  content: <GroupInspector key={savedGroup.id} group={savedGroup} bounds={groupBounds}
                    locked={selectedLayers.some((item) => item.locked)}
                    onRename={(name) => void groupAction({ kind: "rename", name })}
                    onTransform={(placement) => void groupAction({ kind: "transform", placement })}
                    onCopy={() => void groupAction({ kind: "copy" })}
                    onExport={() => void groupAction({ kind: "export" })}
                    onUngroup={() => void groupAction({ kind: "ungroup" })} />,
                } : undefined}
                change={(p) => selected && !selected.locked && patch(selected.id, p)}
                unlock={() => selected && patch(selected.id, { locked: false })}
                upload={() => selected && !selected.locked && choosePhoto(selected.id)}
                retouch={() => selected && !selected.locked && openRetouch(selected.id)}
              />
            )}
          </main>
        </>
      )}
      <EditorDialogs
        dialog={dialog} doc={doc} selected={selected} fontsReady={fontsReady} error={error}
        canExport={!exporting && ready && fontsReady}
        onClose={() => setDialog("")}
        onGraphic={(style) => {
          add("graphic", style);
          setDialog("");
        }}
        onBrandKit={applyBrandKit}
        onNewDocument={(name, width, height, chat) => beginScratch(blank(name, width, height), chat)}
        onRetouch={(photo, maskId) => {
          // Una carga puede reemplazar la foto mientras se guarda la máscara. Se cotejan documento, capa e imagen.
          const active = current.current;
          if (
            active.id !== doc.id ||
            active.layers.find((item) => item.id === photo.id)?.assetId !== photo.assetId
          ) return;
          patch(photo.id, { maskId });
          setDialog("");
        }}
        onShare={() => share(doc).catch(report)}
        onCreatePiece={() => useTemplate(doc)}
        onExport={png}
      />
      <input
        type="file"
        hidden
        ref={upload}
        accept="image/png,image/jpeg,image/webp"
        onChange={async (e) => {
          const f = e.target.files?.[0],
            dest = target.current;
          e.target.value = "";
          if (!f || !dest || !ready) return;
          const key = dest.doc + "/" + dest.layer;
          uploads.current.set(key, f);
          try {
            const id = await storePhoto(f);
            // Una carga lenta solo se aplica si la capa sigue en el documento abierto y conserva esa elección de archivo.
            if (
              current.current.id === dest.doc &&
              uploads.current.get(key) === f
            )
              patch(dest.layer, { assetId: id, maskId: null });
          } catch (err) {
            if (uploads.current.get(key) === f) report(err);
          } finally {
            if (uploads.current.get(key) === f) uploads.current.delete(key);
          }
        }}
      />
      <input
        type="file"
        hidden
        ref={fileImport}
        accept=".qroma"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f || !ready) return;
          try {
            if (creatingLock.current) return;
            const d = await stageImport(f);
            if (d.type !== "template") {
              remember(d);
              openManual(d);
              void save(d);
              return;
            }
            beginScratch(d, false);
          } catch (err) {
            report(err);
          }
        }}
      />
      {unsavedLeaveDialog}
      {discardDialog}
      {dialog !== "preview" && (error || notice) && (
        <div
          role={error ? "alert" : "status"}
          className={"toast " + (error ? "err" : "")}
        >
          <span>{error || notice}</span>
          <button
            aria-label="Cerrar aviso"
            onClick={() => {
              setError("");
              setNotice("");
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
