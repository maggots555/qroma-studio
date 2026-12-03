import { useEffect, useRef, useState, type RefObject } from "react";
import { KeyRound } from "lucide-react";
import { documentSchema, type TemplateDocument } from "./model";
import type { ChatMessage, ConversationRecord } from "./aiApi";
import { photoSamples } from "./photoCatalog";
import { announcementSource, encodeAiDesign, prepareAiDesign, type AiAnnouncementTarget, type CanvasSnapshot, type RetainedCanvas } from "./aiWork";
import { newConversationId, readChat, rememberOpen, rememberedOpen, saveChat } from "./chatHistory";
import { AiChatHeader } from "./AiChatHeader";
import { AiComposer } from "./AiComposer";
import { AiPhaseMark } from "./AiPhaseMark";
import { baseWaitingConfirm, canSendNow, composerSendBlocked, planBoundOpen } from "./pendingResultPlan";
import { useChatMessages } from "./useChatMessages";
import { AiChatIdeas } from "./AiChatIdeas";
import type { RevisionChoice } from "./aiPromptChips";
import { canvasOutro } from "./AiCanvasMotion";
import { chatSizeStep, chatWidthLimits, clampSize, readChatLayout, saveChatLayout, trackSize } from "./chatLayout";
import { aiProviderSummary, isAiConfigured, readAiSettings, subscribeAiSettings, type AiSettings } from "./aiSettings";
import { AiSettingsDialog } from "./AiSettingsDialog";
import { runLocalAiDesign, suggestLocalRevision } from "./aiAgent";
import "./AiChat.css";

// El encargo conserva su foto adjunta y el lienzo desde el que se preparó.
type ComposerDraft = { text: string; announcement?: { docId: string; target: AiAnnouncementTarget } };

/**
 * Espera brevemente si no se canceló, para dejar terminar la animación del lienzo antes de mostrar el diseño.
 */
function waitUntil(ms: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(new DOMException("La espera se canceló.", "AbortError"));
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new DOMException("La espera se canceló.", "AbortError"));
    }, { once: true });
  });
}

/**
 * Chat del modo IA BYOK (Bring Your Own Key).
 * Corre el bucle de diseño 100 % en el navegador con la API Key del usuario y guarda el historial en IndexedDB.
 */
export function AiChat({
  doc,
  initialChatId,
  contentRevision,
  onDocument,
  onWorking,
  onPhase,
  onManual,
  onBlank,
  hasHandEdits,
  getCanvasSnapshot,
  retainedCanvas,
  keepCanvas = false,
  onRegisterOpen,
}: {
  doc: TemplateDocument;
  initialChatId: string | null;
  contentRevision: number;
  onDocument: (doc: TemplateDocument) => void;
  onWorking: (active: boolean) => void;
  onPhase: (phase: string) => void;
  onManual: () => void;
  onBlank: (width: number, height: number) => void;
  /** Indica si el editor tiene pasos de Deshacer que podrían perderse al abrir otro diseño. */
  hasHandEdits: () => boolean;
  getCanvasSnapshot: () => CanvasSnapshot;
  retainedCanvas: RefObject<RetainedCanvas | null>;
  /** Al activar IA, muestra el chat de este anuncio sin sustituir el lienzo por otro diseño. */
  keepCanvas?: boolean;
  /** Permite que la pantalla de conversaciones abra un chat mientras este panel sigue montado. */
  onRegisterOpen?: (open: ((id: string) => void) | null) => void;
}) {
  const thread = useChatMessages();
  const { messages } = thread;
  const [settings, setSettings] = useState<AiSettings>(() => readAiSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [restoringHistory, setRestoringHistory] = useState(true);
  const [conversationId, setConversationId] = useState(() => initialChatId === rememberedOpen() ? initialChatId : initialChatId);
  const [draft, setDraft] = useState<ComposerDraft>({ text: "" });
  const [phase, setPhase] = useState("");
  const [phaseDetail, setPhaseDetail] = useState<string>();
  const [composerHeight, setComposerHeight] = useState(() => readChatLayout().height);
  const [chatWidth, setChatWidth] = useState(() => readChatLayout().width);
  const busy = Boolean(phase);
  const [designed, setDesigned] = useState(false);
  const [saveNote, setSaveNote] = useState("");
  const [pendingOpen, setPendingOpen] = useState<string | null>(null);
  const [savingBase, setSavingBase] = useState(false);
  const [manualBase, setManualBase] = useState(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const chatPanel = useRef<HTMLElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const delivered = useRef(onDocument);
  const workingChanged = useRef(onWorking);
  const phaseChanged = useRef(onPhase);
  const mounted = useRef(false);
  const opening = useRef(0);
  const activeController = useRef<AbortController | null>(null);
  const conversationRef = useRef(conversationId);
  const openChatRef = useRef<(id: string) => void>(() => {});
  delivered.current = onDocument;
  workingChanged.current = onWorking;
  phaseChanged.current = onPhase;
  conversationRef.current = conversationId;

  const configured = isAiConfigured(settings);

  useEffect(() => subscribeAiSettings(setSettings), []);

  /** Actualiza la etapa del lienzo y el aviso del chat. */
  function reportPhase(next: string, detail?: string) {
    setPhase(next);
    setPhaseDetail(detail);
    phaseChanged.current(next);
  }

  useEffect(() => {
    const desk = chatPanel.current?.closest(".desk");
    if (!(desk instanceof HTMLElement)) return;
    // El ancho vive en la cuadrícula. Al cerrar el chat, el inspector recupera su medida.
    desk.style.setProperty("--chat-width", `${chatWidth}px`);
    return () => {
      desk.style.removeProperty("--chat-width");
    };
  }, [chatWidth]);

  useEffect(() => {
    saveChatLayout({ width: chatWidth, height: composerHeight });
  }, [chatWidth, composerHeight]);

  /** Comprueba si el diseño tiene retoques manuales respecto a la última base guardada del chat. */
  function hasCanvasRetouch(chatId: string | null, docId: string, revision: number) {
    const base = retainedCanvas.current;
    return base?.chatId === chatId && base.docId === docId && base.contentRevision !== revision;
  }

  const changedCanvas = hasCanvasRetouch(conversationId, doc.id, contentRevision);
  const baseToConfirm = baseWaitingConfirm({ pendingOpen, busy, changedCanvas, conversationId });
  const inputDisabled = busy || Boolean(pendingOpen);
  const sendBlocked = composerSendBlocked({ saving: savingBase, changedCanvas });
  const ideasAvailable = !restoringHistory && !inputDisabled;
  const showWelcome = ideasAvailable && messages.length === 0 && !baseToConfirm && !saveNote && !manualBase;
  const showIdeas = showWelcome || (ideasAvailable && !designed);

  useEffect(() => {
    if (showWelcome) {
      thread.scroll.current?.scrollTo({ top: 0 });
      return;
    }
    thread.updateScroll();
  }, [messages, phase, phaseDetail, baseToConfirm, saveNote, manualBase, showWelcome]);

  useEffect(() => {
    if (busy) cancelButton.current?.focus({ preventScroll: true });
    else if (!savingBase && returnFocus.current) {
      returnFocus.current = false;
      composer.current?.focus({ preventScroll: true });
    }
  }, [busy, savingBase]);

  useEffect(() => {
    onRegisterOpen?.((id) => openChatRef.current(id));
    return () => onRegisterOpen?.(null);
  }, [onRegisterOpen]);

  useEffect(() => {
    /** Permite entregar un diseño de prueba en el navegador sin invocar una API externa. */
    function onDemo(event: Event) {
      if (activeController.current) return;
      const detail = (event as CustomEvent<unknown>).detail;
      const parsed = documentSchema.safeParse(detail);
      if (!parsed.success) return;
      thread.append({ role: "assistant", text: "Listo el anuncio de prueba." });
      setDesigned(true);
      delivered.current(parsed.data);
    }
    window.addEventListener("qroma-ai-demo", onDemo);
    return () => window.removeEventListener("qroma-ai-demo", onDemo);
  }, []);

  /** Aplica una conversación leída de IndexedDB al estado visible del panel. */
  function activateSaved(row: ConversationRecord) {
    conversationRef.current = row.id;
    rememberOpen(row.id);
    setConversationId(row.id);
    thread.replace(row.messages);
    setDesigned(Boolean(row.qroma));
    setManualBase(Boolean(row.manualBase && row.qroma));
    setSaveNote("");
  }

  /** Carga el hilo del anuncio abierto sin reemplazar el lienzo actual. */
  async function openBound(id: string) {
    const attempt = ++opening.current;
    const snapshot = getCanvasSnapshot();
    const edited = hasCanvasRetouch(id, snapshot.doc.id, snapshot.contentRevision) || hasHandEdits();
    const row = await readChat(id);
    if (!mounted.current || attempt !== opening.current || !row) return;
    activateSaved(row);
    if (planBoundOpen({ hasFile: Boolean(row.qroma), edited, canvasStill: snapshot.revision === getCanvasSnapshot().revision }) === "confirm-edits") {
      setPendingOpen(id);
    } else if (row.qroma) {
      retainedCanvas.current = { chatId: id, docId: snapshot.doc.id, contentRevision: snapshot.contentRevision, qroma: row.qroma };
    }
  }

  /** Abre la versión guardada en una conversación y la aplica al lienzo si la persona lo confirma. */
  async function openSaved(id: string, force = false) {
    if (activeController.current || savingBase) return;
    const attempt = ++opening.current;
    try {
      const row = await readChat(id);
      if (!mounted.current || attempt !== opening.current || !row) return;
      if (row.qroma && !force && (changedCanvas || hasHandEdits())) {
        setPendingOpen(id);
        return;
      }
      setPendingOpen(null);
      activateSaved(row);
      if (row.qroma) {
        const next = await prepareAiDesign(row.qroma);
        if (!mounted.current || attempt !== opening.current) return;
        delivered.current(next);
        const snap = getCanvasSnapshot();
        retainedCanvas.current = { chatId: id, docId: snap.doc.id, contentRevision: snap.contentRevision, qroma: row.qroma };
      }
    } catch (err) {
      if (mounted.current && attempt === opening.current) {
        setSaveNote(err instanceof Error ? err.message : "No se pudo abrir la conversación.");
      }
    }
  }

  openChatRef.current = (id: string) => { void openSaved(id); };

  /** Guarda los cambios manuales del lienzo como nueva base del chat en IndexedDB. */
  async function keepManualChanges(id: string) {
    if (activeController.current || savingBase) return;
    setSavingBase(true);
    setSaveNote("");
    try {
      const snapshot = getCanvasSnapshot();
      const row = await readChat(id);
      const qroma = await encodeAiDesign(snapshot.doc);
      await saveChat({ id, qroma, manualBase: true });
      if (!mounted.current) return;
      retainedCanvas.current = { chatId: id, docId: snapshot.doc.id, contentRevision: snapshot.contentRevision, qroma };
      setPendingOpen(null);
      if (row) activateSaved({ ...row, qroma, manualBase: true });
      else setManualBase(true);
    } catch (err) {
      if (mounted.current) setSaveNote(err instanceof Error ? err.message : "No se pudieron guardar tus cambios.");
    } finally {
      if (mounted.current) setSavingBase(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    const attempt = ++opening.current;
    const id = keepCanvas ? initialChatId : rememberedOpen() || initialChatId;
    if (!id) {
      setRestoringHistory(false);
      return () => { mounted.current = false; };
    }
    const loader = keepCanvas ? openBound(id) : openSaved(id);
    void loader.catch(() => {
      if (mounted.current) setSaveNote("No se pudo abrir el historial.");
    }).finally(() => {
      if (mounted.current && attempt === opening.current) setRestoringHistory(false);
    });
    return () => {
      mounted.current = false;
      opening.current++;
      if (activeController.current) {
        activeController.current.abort();
        activeController.current = null;
        workingChanged.current(false);
      }
    };
  }, []);

  /** Pide una idea al proveedor BYOK configurado para rellenar el formulario de anuncio. */
  function suggestRevision(choice: RevisionChoice) {
    if (!configured) {
      setSettingsOpen(true);
      return Promise.reject(Error("Configura tu API Key en «Configurar IA» para pedir sugerencias."));
    }
    const photos = photoSamples.map(({ id, label }) => ({ id, label }));
    const controller = new AbortController();
    return suggestLocalRevision(
      settings,
      photos,
      {
        ...(choice.tipo ? { tipo: choice.tipo } : {}),
        ...(choice.diseno ? { diseno: choice.diseno } : {}),
        ...(choice.formato ? { formato: choice.formato } : {}),
      },
      controller.signal,
    );
  }

  /** Cancela inmediatamente el bucle BYOK y las peticiones fetch en curso. */
  function cancelWork() {
    const controller = activeController.current;
    if (!controller) return;
    controller.abort();
  }

  /** Envía el encargo al bucle agéntico local usando la API Key configurada por el usuario. */
  async function send(override?: string, target?: AiAnnouncementTarget) {
    const text = (override ?? draft.text).trim();
    if (!canSendNow({ hasText: Boolean(text), working: Boolean(activeController.current), saving: savingBase, pendingOpen: Boolean(pendingOpen) })) return;
    if (!configured) {
      setSettingsOpen(true);
      setSaveNote("Configura tu API Key (Gemini u OpenAI-compatible) para diseñar con IA.");
      return;
    }
    const snapshot = getCanvasSnapshot();
    if (hasCanvasRetouch(conversationRef.current, snapshot.doc.id, snapshot.contentRevision)) return;
    const announcement = target ? { docId: snapshot.doc.id, target } : override === undefined ? draft.announcement : undefined;
    if (announcement && (announcement.docId !== snapshot.doc.id || manualBase)) {
      setSaveNote("Para usar el anuncio preparado, vuelve a su plantilla o crea uno nuevo.");
      return;
    }

    const id = conversationRef.current ?? newConversationId();
    conversationRef.current = id;
    rememberOpen(id);
    setConversationId(id);
    setDraft({ text: "" });
    setSaveNote("");

    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: "user", text };
    const previousMessages = thread.latest.current;
    const withUser = [...previousMessages, userMessage];
    thread.append(userMessage);
    void saveChat({ id, messages: withUser }).catch(() => {});

    const controller = new AbortController();
    activeController.current = controller;
    workingChanged.current(true);
    returnFocus.current = true;
    reportPhase("preparando el diseño");

    try {
      const source = announcement ? announcementSource(snapshot.doc.name, announcement.target) : snapshot.doc;
      const result = await runLocalAiDesign({
        settings,
        prompt: text,
        history: previousMessages,
        source,
        continueFromCanvas: manualBase || !announcement,
        signal: controller.signal,
        onPhase: (nextPhase, detail) => {
          if (mounted.current && activeController.current === controller) reportPhase(nextPhase, detail);
        },
      });
      if (!mounted.current || activeController.current !== controller) return;

      reportPhase("guardando resultado");
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: result.text,
        ...(result.preview ? { preview: result.preview } : {}),
      };
      const updatedMessages = [...withUser, assistantMessage];
      await saveChat({
        id,
        messages: updatedMessages,
        ...(result.qroma ? { qroma: result.qroma, manualBase: false } : {}),
      });
      if (!mounted.current || activeController.current !== controller) return;

      thread.append(assistantMessage);
      if (result.doc && result.qroma) {
        reportPhase("listo");
        await waitUntil(canvasOutro.fillMs + canvasOutro.holdMs, controller.signal).catch(() => {});
        if (!mounted.current) return;
        delivered.current(result.doc);
        const after = getCanvasSnapshot();
        retainedCanvas.current = { chatId: id, docId: after.doc.id, contentRevision: after.contentRevision, qroma: result.qroma };
        setDesigned(true);
        setManualBase(false);
      }
    } catch (error) {
      if (!mounted.current) return;
      if (controller.signal.aborted) {
        setSaveNote("Generación cancelada.");
      } else {
        const message = error instanceof Error ? error.message : "No se pudo completar el diseño con IA.";
        setSaveNote(message);
        setDraft({ text, announcement });
      }
    } finally {
      if (activeController.current === controller) {
        activeController.current = null;
        workingChanged.current(false);
        reportPhase("");
      }
    }
  }

  return (
    <aside id="editor-inspector" className="inspector ai-chat" aria-label="Chat de diseño" ref={chatPanel}>
      <div
        className="ai-chat-width"
        role="separator"
        aria-orientation="vertical"
        aria-label="Ancho del chat"
        aria-valuemin={chatWidthLimits.min}
        aria-valuemax={chatWidthLimits.max}
        aria-valuenow={chatWidth}
        tabIndex={0}
        onPointerDown={(event) => {
          event.preventDefault();
          trackSize(event, "x", chatWidth, -1, chatWidthLimits, setChatWidth);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.key === "ArrowLeft" ? chatSizeStep : -chatSizeStep;
          setChatWidth((width) => clampSize(width + step, chatWidthLimits));
        }}
      />
      <AiChatHeader
        generating={busy}
        cancelDisabled={phase === "guardando resultado" || phase === "listo"}
        manualDisabled={savingBase}
        configured={configured}
        providerLabel={aiProviderSummary(settings)}
        cancelButton={cancelButton}
        onCancel={cancelWork}
        onManual={onManual}
        onSettings={() => setSettingsOpen(true)}
      />
      <div className="ai-log" ref={thread.scroll} data-welcome={showWelcome || undefined}>
        {!configured && !busy && (
          <div className="ai-assistant ai-confirm" role="region" aria-label="Configurar IA local">
            <p>Conecta tu propia API Key (Google Gemini o cualquier API OpenAI-compatible) para diseñar directo desde tu navegador.</p>
            <button type="button" className="ai-keep" onClick={() => setSettingsOpen(true)}>
              <KeyRound size={14} aria-hidden="true" /> Configurar API Key
            </button>
          </div>
        )}
        {messages.map((message, index) => (
          <article key={message.id ?? index} className={message.role === "user" ? "ai-user" : "ai-assistant"}>
            <p>{message.text}</p>
            {message.preview && <img src={"data:image/png;base64," + message.preview} alt="Miniatura del anuncio" />}
          </article>
        ))}
        {baseToConfirm && (
          <div className="ai-assistant ai-confirm" role={pendingOpen ? "alertdialog" : "group"} aria-label={pendingOpen ? "Abrir diseño guardado" : "Cambios manuales en el lienzo"}>
            <p role={pendingOpen ? undefined : "status"}>Hay cambios en el lienzo. Puedes conservarlos como base para el próximo encargo.</p>
            <button type="button" className="ai-keep" disabled={savingBase} onClick={() => void keepManualChanges(baseToConfirm)}>
              {savingBase ? "Guardando cambios…" : "Conservar mis cambios"}
            </button>
            <button type="button" disabled={savingBase} onClick={() => void openSaved(baseToConfirm, true)}>
              {pendingOpen ? "Abrir" : "Abrir versión guardada"}
            </button>
            {pendingOpen && <button type="button" disabled={savingBase} onClick={() => setPendingOpen(null)}>Cancelar</button>}
          </div>
        )}
        {saveNote && <p className="ai-assistant ai-feedback" role="status">{saveNote}</p>}
        {manualBase && !pendingOpen && !changedCanvas && !busy && <p className="ai-assistant ai-feedback" role="status">La IA continuará desde el lienzo actual.</p>}
        {busy && <AiPhaseMark phase={phase} detail={phaseDetail} />}
        {showIdeas && (
          <AiChatIdeas
            welcome={showWelcome}
            width={doc.width}
            height={doc.height}
            sendBlocked={inputDisabled || sendBlocked}
            preserveCanvas={manualBase}
            onBlank={onBlank}
            onSendRevision={(prompt, target) => { void send(prompt, target); }}
            onSuggest={suggestRevision}
          />
        )}
      </div>
      <AiComposer
        inputRef={composer}
        value={draft.text}
        height={composerHeight}
        inputDisabled={inputDisabled}
        sendBlocked={sendBlocked}
        onChange={(text) => setDraft((current) => text.trim() ? { ...current, text } : { text })}
        onHeightChange={setComposerHeight}
        onSend={send}
      />
      {settingsOpen && (
        <AiSettingsDialog
          onClose={() => setSettingsOpen(false)}
          onSaved={(saved) => {
            setSettings(saved);
            setSaveNote("");
          }}
        />
      )}
    </aside>
  );
}
