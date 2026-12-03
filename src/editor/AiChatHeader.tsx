import { useId, type RefObject } from "react";
import { KeyRound, Sparkles } from "lucide-react";
import "./AiPalette.css";
import "./AiChatHeader.css";

/** Dibuja tres ondas decorativas alrededor del título y les da un degradado propio del encabezado. */
function AiChatWaves() {
  const colors = useId();
  return (
    <svg className="ai-chat-waves" viewBox="0 0 320 54" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={colors} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="320" y2="54">
          <stop offset="0%" stopColor="var(--ai-spectrum-blue)" />
          <stop offset="24%" stopColor="var(--ai-spectrum-cyan)" />
          <stop offset="51%" stopColor="var(--ai-spectrum-violet)" />
          <stop offset="76%" stopColor="var(--ai-spectrum-pink)" />
          <stop offset="100%" stopColor="var(--ai-spectrum-gold)" />
        </linearGradient>
      </defs>
      {/* Las curvas rebasan el ancho visible para ocultar sus puntas cuando se desplazan. */}
      <g fill="none" stroke={`url(#${colors})`} strokeLinecap="round">
        <path className="ai-chat-wave ai-chat-wave-top" vectorEffect="non-scaling-stroke"
          d="M-48 12 C-22 5 -3 8 16 12 S50 16 70 10 S105 7 123 12 S153 15 176 9 S212 7 232 12 S269 15 288 10 S324 6 344 12 S372 17 389 10" />
        <path className="ai-chat-wave ai-chat-wave-middle" vectorEffect="non-scaling-stroke"
          d="M-48 41 C-21 45 -8 40 13 37 S45 41 68 43 S105 35 126 39 S154 44 176 40 S213 34 232 39 S268 45 291 39 S325 36 348 40 S374 44 389 38" />
        <path className="ai-chat-wave ai-chat-wave-bottom" vectorEffect="non-scaling-stroke"
          d="M-48 48 C-24 44 -5 48 19 49 S50 46 72 46 S109 52 132 49 S161 44 183 47 S218 51 239 48 S274 44 297 47 S332 51 351 48 S374 44 389 47" />
      </g>
    </svg>
  );
}

/** Enmarca el modo IA con ondas, da acceso rápido a la clave BYOK y muestra Cancelar o A mano. */
export function AiChatHeader({
  generating,
  cancelDisabled,
  manualDisabled,
  configured,
  providerLabel,
  cancelButton,
  onCancel,
  onManual,
  onSettings,
}: {
  generating: boolean;
  cancelDisabled: boolean;
  manualDisabled: boolean;
  configured: boolean;
  providerLabel: string;
  cancelButton: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onManual: () => void;
  onSettings: () => void;
}) {
  return (
    <header className="ai-chat-head" data-generating={generating || undefined}>
      <div className="ai-chat-heading">
        <AiChatWaves />
        <strong><Sparkles aria-hidden="true" /> Diseño asistido</strong>
      </div>
      {!generating && (
        <button
          type="button"
          className={configured ? "ai-settings-btn ai-settings-ready" : "ai-settings-btn"}
          title={`Configurar IA (${providerLabel})`}
          aria-label={`Configurar IA (${providerLabel})`}
          onClick={onSettings}
          disabled={manualDisabled}
        >
          <KeyRound size={14} aria-hidden="true" />
        </button>
      )}
      {generating ? (
        <button type="button" className="ai-cancel" ref={cancelButton} aria-label="Cancelar generación"
          onClick={onCancel} disabled={cancelDisabled}>Cancelar</button>
      ) : <button type="button" onClick={onManual} disabled={manualDisabled}>A mano</button>}
    </header>
  );
}
