import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import type Konva from "konva";
import { innerTextLayer } from "./badgeLayout";
import { layerTextLimit, type LayerData } from "./model";
import { effectiveVerticalAlign, verticalTextOffset, type TextVerticalAlign } from "./textVerticalAlign";
import { layoutCurvedText } from "./curvedTextLayout";
import { hasCurvedText } from "./textCurve";
import { layoutWordText } from "./wordTextLayout";
import { fontFamilyStack } from "./typography";

/** Lee la caja y la tipografía que Konva dibujó, en píxeles del anuncio antes de aplicar el zoom. */
export function canvasTextLayout(node: Konva.Text) {
  // El origen ya incluye el giro de la capa y los desplazamientos internos de distintivos y logos.
  const { x, y, rotation } = node.getAbsoluteTransform(node.getStage() ?? undefined).decompose();
  // Konva combina ambos valores, pero el campo de edición los recibe por separado.
  const styles = node.fontStyle().split(" ");
  return {
    x,
    y,
    rotation,
    width: node.width(),
    height: node.height(),
    fontFamily: node.fontFamily(),
    bold: styles.includes("bold"),
    italic: styles.includes("italic"),
    fontSize: node.fontSize(),
    lineHeight: node.lineHeight(),
    letterSpacing: node.letterSpacing(),
    align: node.align() as "left" | "center" | "right",
    verticalAlign: (node.verticalAlign() || "top") as TextVerticalAlign,
    lines: node.textArr.length,
  };
}

/** Coloca el campo nativo sobre la caja completa de un texto o distintivo con estilos por palabra o curvatura. */
export function canvasWordTextLayout(node: Konva.Shape, item: LayerData): ReturnType<typeof canvasTextLayout> {
  const { x, y, rotation } = node.getAbsoluteTransform(node.getStage() ?? undefined).decompose();
  const inner = innerTextLayer(item);
  const text = hasCurvedText(inner) ? layoutCurvedText(inner) : layoutWordText(inner);
  // El borrador usa la tipografía general y las dimensiones útiles (descontando padding/recortes en distintivos).
  return {
    x, y, rotation, width: inner.width, height: inner.height, fontFamily: fontFamilyStack(text.family), bold: item.bold, italic: Boolean(item.italic),
    fontSize: text.fontSize, lineHeight: text.leading, letterSpacing: text.fontSize * text.tracking,
    align: item.align, verticalAlign: effectiveVerticalAlign(item), lines: text.lines.length,
  };
}

/** Superpone un campo nativo sobre el texto. Confirma una sola vez y permite descartar el borrador. */
export function CanvasTextEditor({ name, value, layout, scale, onFinish }: {
  name: string;
  value: string;
  layout: ReturnType<typeof canvasTextLayout>;
  scale: number;
  onFinish: (text?: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);

  useLayoutEffect(() => {
    // Selecciona el texto para facilitar un reemplazo sin desplazar el lienzo al enfocar.
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);

  /** Entrega el borrador o cancela la edición, incluso si cerrar el campo también dispara un blur. */
  function finish(text?: string) {
    if (finished.current) return;
    finished.current = true;
    onFinish(text);
  }

  /** Confirma con Enter, cancela con Esc y conserva los saltos con Mayús + Enter. */
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey)) return;
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === "Escape" ? undefined : event.currentTarget.value);
  }

  // Conserva la caja del texto a su escala actual y da espacio para editar cuando el zoom es muy pequeño.
  const width = Math.max(112, layout.width * scale);
  const height = Math.max(36, layout.height * scale);
  const fontSize = Math.max(14, layout.fontSize * scale);
  const textHeight = Math.max(1, layout.lines) * fontSize * layout.lineHeight;
  // Mantiene un respiro mínimo de 3 px y replica la alineación vertical (arriba, centro o abajo) del lienzo.
  const paddingTop = Math.max(3, verticalTextOffset(height - 3, textHeight, layout.verticalAlign));
  return (
    <textarea
      ref={input}
      className="canvas-text-editor"
      aria-label={`Editar ${name} en el lienzo`}
      defaultValue={value}
      maxLength={layerTextLimit}
      onBlur={(event) => finish(event.currentTarget.value)}
      onKeyDown={keyDown}
      style={{
        left: layout.x * scale,
        top: layout.y * scale,
        width,
        height,
        transform: `rotate(${layout.rotation}deg)`,
        fontFamily: layout.fontFamily.includes('"') ? layout.fontFamily : fontFamilyStack(layout.fontFamily),
        fontWeight: layout.bold ? 700 : 400,
        fontStyle: layout.italic ? "italic" : "normal",
        fontSize,
        lineHeight: layout.lineHeight,
        letterSpacing: layout.letterSpacing * scale,
        textAlign: layout.align,
        paddingTop,
      }}
    />
  );
}
