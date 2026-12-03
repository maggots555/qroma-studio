import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Brush, Eraser, Eye, Redo2, RotateCcw, Undo2, WandSparkles } from "lucide-react";
import { Dialog } from "./Dialogs";
import { uid, type LayerData } from "./model";
import { RetouchCanvas, type BrushMode, type BrushPoint, type RetouchTool } from "./RetouchCanvas";
import { captureMask, restoreMask } from "./retouchMask";
import { describePhoto } from "./assetCard";
import { clearLightBackground, paintMask, prepareRetouch, retouchLimits, type RetouchWork } from "./photoRetouch";
import { toBlob } from "./Scene";
import { assets } from "./storage";

type History = { undo: Uint8Array[]; redo: Uint8Array[] };

// Cada paso ocupa hasta 4 MB. Limitamos el historial para que se pueda usar también en teléfonos.
const historyLimit = 8;

/** Dibuja el original o aplica la máscara de transparencia sin cambiar ninguno de los dos. */
function drawPreview(display: HTMLCanvasElement, work: RetouchWork, comparing: boolean) {
  const ctx = display.getContext("2d")!;
  ctx.clearRect(0, 0, display.width, display.height);
  ctx.drawImage(work.source.canvas, 0, 0);
  if (!comparing) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(work.mask.canvas, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  }
}

/** Lee todos los píxeles de la máscara para guardarlos en el historial o quitar el fondo claro. */
function readMask(mask: CanvasRenderingContext2D) {
  return mask.getImageData(0, 0, mask.canvas.width, mask.canvas.height);
}

/**
 * Permite borrar o recuperar zonas de la foto y deshacer cada cambio mientras el diálogo está abierto.
 * Si el borde es oscuro, avisa que quitar el fondo claro no recorta esa foto.
 * Al aplicar, guarda únicamente la máscara y entrega su identificador al editor.
 */
export function Retouch({
  item,
  onClose,
  onApply,
}: {
  item: LayerData;
  onClose: () => void;
  onApply: (mask: string) => void;
}) {
  const display = useRef<HTMLCanvasElement>(null);
  const work = useRef<RetouchWork | null>(null);
  const opened = useRef(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [history, setHistory] = useState<History>({ undo: [], redo: [] });
  const [mode, setMode] = useState<RetouchTool>("erase");
  const [size, setSize] = useState(30);
  const [tolerance, setTolerance] = useState(42);
  const [comparing, setComparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [darkNote, setDarkNote] = useState("");
  const editable = !!dimensions && !busy && !comparing;

  useEffect(() => {
    let current = true;
    opened.current = true;
    setDarkNote("");
    /** Carga la foto original y recupera la máscara guardada, si la foto ya se retocó. */
    async function prepare() {
      if (!item.assetId) return;
      const prepared = await prepareRetouch(item.assetId, item.maskId);
      const canvas = display.current;
      if (!current || !canvas) return;
      // La vista usa los mismos píxeles que la máscara para poder pintar directamente sobre ella.
      const { width, height } = prepared.mask.canvas;
      canvas.width = width;
      canvas.height = height;
      work.current = prepared;
      drawPreview(canvas, work.current, false);
      // La misma ficha que ve la receta. El aviso aparece donde está el botón de quitar fondo claro.
      const source = prepared.source;
      const card = describePhoto(source.getImageData(0, 0, source.canvas.width, source.canvas.height));
      setDarkNote(card.background === "dark" ? card.note : "");
      setDimensions({ width, height });
    }
    void prepare().catch((reason: unknown) => {
      if (current) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => {
      current = false;
      opened.current = false;
    };
  }, [item.assetId, item.maskId]);

  /** Vuelve a pintar la vista con la máscara resultante de la última acción. */
  function redraw(original = comparing) {
    if (display.current && work.current) drawPreview(display.current, work.current, original);
  }

  /** Recuerda el estado previo a un trazo o un ajuste y descarta los pasos que se podían rehacer. */
  function remember(pixels: ImageData) {
    const alpha = captureMask(pixels);
    setHistory((old) => ({
      undo: [...old.undo.slice(1 - historyLimit), alpha],
      redo: [],
    }));
  }

  /** Conserva un solo paso por trazo completo, antes de pintar el primer punto. */
  function beginStroke() {
    if (work.current) remember(readMask(work.current.mask));
  }

  /** Borra o repone alfa con un pincel redondo. Los puntos y el diámetro están en píxeles de la máscara. */
  function paint(tool: BrushMode, point: BrushPoint, last?: BrushPoint) {
    if (!work.current || !editable) return;
    paintMask(work.current.mask, tool, size, point, last);
    redraw();
  }

  /** Vuelve a un paso anterior o posterior e intercambia la máscara actual con la guardada. */
  function step(direction: keyof History) {
    const mask = work.current?.mask;
    const previous = history[direction].at(-1);
    if (!editable || !mask || !previous) return;
    const other = direction === "undo" ? "redo" : "undo";
    // Las listas forman un historial de hasta ocho cambios en total, incluidos los que se pueden rehacer.
    const next = { ...history };
    next[direction] = history[direction].slice(0, -1);
    next[other] = [...history[other], captureMask(readMask(mask))];
    setHistory(next);
    restoreMask(mask, previous);
    redraw();
  }

  /** Usa los atajos de deshacer y rehacer solamente dentro del retoque. */
  function handleHistoryKey(event: KeyboardEvent<HTMLDialogElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    step(key === "y" || event.shiftKey ? "redo" : "undo");
  }

  /** Quita el fondo claro conectado al borde y registra el resultado como un cambio reversible. */
  function clearBackground() {
    const current = work.current;
    if (!current || !editable) return;
    const pixels = readMask(current.mask);
    remember(pixels);
    clearLightBackground(current, tolerance, pixels);
    redraw();
  }

  /** Repone toda la foto y conserva la máscara anterior en el historial del diálogo. */
  function resetMask() {
    const mask = work.current?.mask;
    if (!mask || !editable) return;
    remember(readMask(mask));
    mask.fillStyle = "white";
    mask.fillRect(0, 0, mask.canvas.width, mask.canvas.height);
    redraw();
  }

  /** Guarda el PNG de la máscara y lo aplica si el mismo diálogo sigue abierto al terminar. */
  async function applyMask() {
    const mask = work.current?.mask;
    if (!mask || busy) return;
    try {
      setBusy(true);
      setError("");
      const id = uid();
      await assets.put(id, await toBlob(mask.canvas));
      if (opened.current) onApply(id);
    } catch (reason) {
      if (opened.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setBusy(false);
      }
    }
  }

  return (
    <Dialog title={"Retocar · " + item.name} onClose={onClose} onKeyDown={handleHistoryKey} wide>
      <div className="retouch">
        <RetouchCanvas
          display={display}
          dimensions={dimensions}
          brushSize={size}
          mode={mode}
          comparing={comparing}
          blocked={busy}
          onPan={() => setMode(mode === "pan" ? "erase" : "pan")}
          onStrokeStart={beginStroke}
          onStroke={paint}
        />
        {!dimensions && !error && <p role="status">Cargando foto…</p>}
        <div className="brush-tools" role="group" aria-label="Herramientas de retoque">
          <button
            className={mode === "erase" && !comparing ? "active" : ""}
            aria-pressed={mode === "erase" && !comparing}
            disabled={!dimensions || busy}
            onClick={() => { setMode("erase"); setComparing(false); redraw(false); }}
          >
            <Eraser /> Borrar
          </button>
          <button
            className={mode === "restore" && !comparing ? "active" : ""}
            aria-pressed={mode === "restore" && !comparing}
            disabled={!dimensions || busy}
            onClick={() => { setMode("restore"); setComparing(false); redraw(false); }}
          >
            <Brush /> Recuperar
          </button>
          <button disabled={!editable} onClick={clearBackground}>
            <WandSparkles /> Quitar fondo claro
          </button>
        </div>
        {darkNote && <p role="status">{darkNote}</p>}
        <div className="retouch-adjustments">
          <label>
            <span>Pincel <output>{size} px</output></span>
            <input aria-label="Tamaño del pincel" type="range" min={retouchLimits.brush.min} max={retouchLimits.brush.max} value={size}
              onChange={(event) => setSize(+event.target.value)} />
          </label>
          <label>
            <span>Tolerancia del fondo <output>{tolerance}</output></span>
            <input aria-label="Tolerancia del fondo" type="range" min={retouchLimits.tolerance.min} max={retouchLimits.tolerance.max} value={tolerance}
              onChange={(event) => setTolerance(+event.target.value)} />
          </label>
        </div>
        <div className="retouch-history" role="group" aria-label="Historial y comparación">
          <button title="Deshacer retoque" aria-label="Deshacer retoque" disabled={!editable || !history.undo.length}
            onClick={() => step("undo")}><Undo2 /></button>
          <button title="Rehacer retoque" aria-label="Rehacer retoque" disabled={!editable || !history.redo.length}
            onClick={() => step("redo")}><Redo2 /></button>
          <button title="Restaurar original" aria-label="Restaurar original" disabled={!editable} onClick={resetMask}>
            <RotateCcw />
          </button>
          <button
            className={comparing ? "active" : ""}
            aria-pressed={comparing}
            disabled={!dimensions || busy}
            onClick={() => { setComparing(!comparing); redraw(!comparing); }}
          >
            <Eye /> Ver original
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="dialog-actions">
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!dimensions || busy} onClick={applyMask}>
            {busy ? "Aplicando…" : "Aplicar retoque"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
