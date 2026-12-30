import { useEffect, useRef, useState } from "react";
import { Music, Trash2 } from "lucide-react";
import { probeAudioEncodingInfo, type MotionAudioSupport } from "./audioEncoder";
import { maxMotionAudioBytes, type MotionAudioInput } from "./audioTrack";
import "./ExportAudioControls.css";

/**
 * Controles en tema oscuro para adjuntar una pista de audio opcional (MP3, WAV, M4A, OGG o WebM)
 * al exportar video MP4 o WebM en el navegador, con volumen, inicio, desvanecido final y bucle.
 */
export function ExportAudioControls({
  format,
  value,
  disabled,
  onChange,
}: {
  format: "mp4" | "webm";
  value: MotionAudioInput | null;
  disabled: boolean;
  onChange: (next: MotionAudioInput | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [support, setSupport] = useState<MotionAudioSupport | null | "checking">("checking");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    let active = true;
    setSupport("checking");
    void probeAudioEncodingInfo(format).then((detected) => {
      if (active) setSupport(detected);
    });
    return () => {
      active = false;
    };
  }, [format]);

  /** Valida el archivo elegido por la persona y lo carga como pista opcional de exportación. */
  function handlePickFile(file: File | undefined) {
    setLocalError("");
    if (!file) return;
    if (file.size <= 0) {
      setLocalError("El archivo de audio está vacío.");
      return;
    }
    if (file.size > maxMotionAudioBytes) {
      setLocalError("El archivo de audio supera los 24 MB permitidos.");
      return;
    }
    onChange({
      data: file,
      name: file.name,
      volume: value?.volume ?? 0.85,
      trimStartSeconds: value?.trimStartSeconds ?? 0,
      fadeInSeconds: value?.fadeInSeconds ?? 0.25,
      fadeOutSeconds: value?.fadeOutSeconds ?? 1.2,
      loop: value?.loop ?? true,
    });
  }

  /** Actualiza un ajuste numérico o booleano conservando el archivo de audio actual. */
  function patchAudio(patch: Partial<MotionAudioInput>) {
    if (!value) return;
    onChange({ ...value, ...patch });
  }

  const audioUnsupported = support === null;
  const volumePct = Math.round((value?.volume ?? 0.85) * 100);
  const codecLabel = support && support !== "checking"
    ? support.codec === "aac"
      ? support.engine === "wasm"
        ? "AAC-LC (WASM)"
        : "AAC-LC"
      : format === "webm"
        ? "Opus (WebM)"
        : "Opus (ISO BMFF)"
    : null;

  return (
    <div className="export-audio-box">
      <div className="export-audio-header">
        <span className="export-motion-label">Pista de audio (opcional)</span>
        <input
          ref={inputRef}
          type="file"
          className="export-audio-hidden-input"
          aria-label="Seleccionar archivo de audio"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
          disabled={disabled || audioUnsupported}
          onChange={(event) => {
            handlePickFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {!value ? (
          <button
            type="button"
            className="export-audio-pick-btn"
            disabled={disabled || audioUnsupported}
            onClick={() => inputRef.current?.click()}
          >
            <Music size={14} aria-hidden="true" />
            <span>Agregar audio (MP3, WAV, M4A, OGG)</span>
          </button>
        ) : (
          <div className="export-audio-pill">
            <Music size={13} aria-hidden="true" />
            <span className="export-audio-name" title={value.name ?? "Audio seleccionado"}>
              {value.name ?? "Audio seleccionado"}
            </span>
            <button
              type="button"
              className="export-audio-remove-btn"
              disabled={disabled}
              aria-label="Quitar pista de audio"
              title="Quitar pista de audio"
              onClick={() => {
                setLocalError("");
                onChange(null);
              }}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {value && (
        <div className="export-audio-fields">
          <label className="export-audio-range">
            <span>Volumen ({volumePct} %)</span>
            <input
              type="range"
              aria-label="Volumen de audio"
              min={0}
              max={100}
              step={5}
              disabled={disabled}
              value={volumePct}
              onChange={(event) => patchAudio({ volume: Number(event.target.value) / 100 })}
            />
          </label>
          <div className="export-audio-numbers">
            <label>
              <span>Inicio (s)</span>
              <input
                type="number"
                aria-label="Segundo de inicio del audio"
                min={0}
                max={600}
                step={0.5}
                disabled={disabled}
                value={value.trimStartSeconds ?? 0}
                onChange={(event) => patchAudio({ trimStartSeconds: Math.max(0, Number(event.target.value) || 0) })}
              />
            </label>
            <label>
              <span>Entrada (s)</span>
              <input
                type="number"
                aria-label="Desvanecido inicial del audio en segundos"
                min={0}
                max={10}
                step={0.25}
                disabled={disabled}
                value={value.fadeInSeconds ?? 0.25}
                onChange={(event) => patchAudio({ fadeInSeconds: Math.max(0, Math.min(10, Number(event.target.value) || 0)) })}
              />
            </label>
            <label>
              <span>Desvanecido final (s)</span>
              <input
                type="number"
                aria-label="Desvanecido final del audio en segundos"
                min={0}
                max={10}
                step={0.2}
                disabled={disabled}
                value={value.fadeOutSeconds ?? 1.2}
                onChange={(event) => patchAudio({ fadeOutSeconds: Math.max(0, Math.min(10, Number(event.target.value) || 0)) })}
              />
            </label>
          </div>
          <label className="check export-audio-loop">
            <input
              type="checkbox"
              disabled={disabled}
              checked={value.loop !== false}
              onChange={(event) => patchAudio({ loop: event.target.checked })}
            />
            Repetir audio si es más corto que el video
          </label>
          {codecLabel && (
            <p className="export-audio-codec-hint">
              Códec de audio en este navegador:{" "}
              <strong>{codecLabel}</strong>{" "}
              a 48 kHz estéreo.
            </p>
          )}
        </div>
      )}

      {audioUnsupported && (
        <p className="export-audio-codec-hint">
          Este navegador no soporta codificación de audio para este formato; el video se exportará sin sonido.
        </p>
      )}
      {localError && <p className="export-motion-error" role="alert">{localError}</p>}
    </div>
  );
}
