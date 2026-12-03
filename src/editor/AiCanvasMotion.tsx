import { useEffect, useState, type CSSProperties } from "react";
import "./AiPalette.css";
import "./AiCanvasMotion.css";

// Cada etapa del trabajo deja el agua en un tramo del lienzo. El 100 % solo llega cuando el anuncio ya está.
// Entre una etapa y la siguiente queda un hueco: la espera puede subir un poco, sin adelantarse a la etapa que falta.
const stageLevels = [
  { phases: ["en cola", "preparando el diseño"], level: 0.12 },
  { phases: ["pensando"], level: 0.3 },
  { phases: ["viendo el catálogo"], level: 0.46 },
  { phases: ["midiendo"], level: 0.64 },
  { phases: ["dibujando"], level: 0.82 },
  { phases: ["guardando resultado"], level: 0.93 },
  // El cierre llega al borde. El chat espera estos tiempos antes de mostrar el anuncio y de quitar el velo.
  { phases: ["listo"], level: 1 },
] as const;

// fillMs es la subida final. holdMs deja el agua llena. fadeMs es la retirada, y coincide con el CSS.
export const canvasOutro = { fillMs: 1050, holdMs: 280, fadeMs: 800 };

/** Devuelve el nivel de 0 a 1 que corresponde a la etapa, o null si esa etapa no debe mover el agua. */
export function fillCeiling(phase: string) {
  return stageLevels.find((stage) => (stage.phases as readonly string[]).includes(phase))?.level ?? null;
}

/**
 * Tope del avance lento mientras la etapa no cambia.
 * Queda un poco antes del nivel de la etapa siguiente. null si no hay hacia dónde subir.
 */
export function creepCap(phase: string) {
  const index = stageLevels.findIndex((stage) => (stage.phases as readonly string[]).includes(phase));
  const next = stageLevels[index + 1];
  if (index < 0 || !next) return null;
  return next.level - 0.02;
}

// Los carriles son alturas dentro del agua. Cada Q tiene su tamaño máximo en píxeles,
// un ciclo de nado y una posición horizontal para la versión estática.
const fishSchool = [
  { role: "lead", lane: "48%", rest: "36%", size: 34, duration: "15s", delay: "-3.8s", bubbles: true },
  { role: "near", lane: "73%", rest: "65%", size: 22, duration: "18s", delay: "-13.2s", bubbles: true },
  { role: "middle", lane: "23%", rest: "75%", size: 18, duration: "20s", delay: "-3s", bubbles: false },
  { role: "lower", lane: "84%", rest: "16%", size: 20, duration: "17s", delay: "-12s", bubbles: false },
  { role: "upper", lane: "34%", rest: "55%", size: 16, duration: "19s", delay: "-14s", bubbles: false },
] as const;

// Unas cuantas burbujas dispersas dan profundidad. Sus duraciones y retrasos evitan que suban en fila.
const waterBubbles = [
  { left: "13%", size: 4, duration: "5.6s", delay: "-2.3s", sway: "12px" },
  { left: "33%", size: 6, duration: "7.2s", delay: "-4.6s", sway: "-14px" },
  { left: "71%", size: 4, duration: "6.4s", delay: "-3.4s", sway: "-8px" },
  { left: "88%", size: 7, duration: "8.3s", delay: "-5.8s", sway: "11px" },
] as const;

/**
 * Cubre el lienzo con agua que sube según la etapa del trabajo.
 * El espacio visible del agua decide cuáles Q se muestran durante la espera.
 */
export function AiCanvasMotion({ phase }: { phase: string }) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    const ceiling = fillCeiling(phase);
    const cap = creepCap(phase);
    // Una etapa conocida solo puede subir el nivel. Reconectar deja el agua donde estaba.
    if (ceiling != null) setLevel((current) => Math.max(current, ceiling));
    if (cap == null) return;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Medio punto porcentual cada poco. Así una etapa larga se mueve sin verse terminada.
    const timer = window.setInterval(() => {
      // Leer la preferencia en cada avance también cubre si cambia durante la espera.
      if (motionPreference.matches) return;
      setLevel((current) => current >= cap ? current : Math.min(cap, current + 0.005));
    }, 900);
    return () => window.clearInterval(timer);
  }, [phase]);

  return (
    <div
      className={phase === "listo" ? "ai-canvas-motion is-done" : "ai-canvas-motion"}
      style={{ "--water-level": level } as CSSProperties}
      aria-hidden="true"
    >
      <div className="ai-water-fill">
        <div className="ai-water-life">
          {waterBubbles.map((bubble) => (
            <span
              key={bubble.left}
              className="ai-bubble ai-water-bubble"
              style={{
                left: bubble.left,
                "--bubble-size": `${bubble.size}px`,
                "--bubble-time": bubble.duration,
                "--bubble-delay": bubble.delay,
                "--bubble-sway": bubble.sway,
              } as CSSProperties}
            />
          ))}
          {fishSchool.map((fish) => (
            <span
              key={fish.role}
              className={`ai-fish ai-fish--${fish.role}`}
              style={{
                "--fish-lane": fish.lane,
                "--fish-size": `${fish.size}px`,
                "--fish-time": fish.duration,
                "--fish-delay": fish.delay,
                "--fish-rest": fish.rest,
              } as CSSProperties}
            >
              <span className="ai-fish-body">Q</span>
              {fish.bubbles && (
                <>
                  <span className="ai-bubble ai-fish-bubble" />
                  <span className="ai-bubble ai-fish-bubble ai-fish-bubble--small" />
                </>
              )}
            </span>
          ))}
        </div>
        <div className="ai-water-wave" />
      </div>
    </div>
  );
}
