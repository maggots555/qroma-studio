import { useEffect, useRef, useState } from "react";
import { Music, Square, Trash2, Volume2 } from "lucide-react";
import {
  ambientAudioPresetMeta,
  ambientAudioPresets,
  encodePcmToWavBytes,
  synthesizeAmbientAudioPcm,
  type AmbientAudioPreset,
} from "./ambientAudioSynth";
import { probeAudioEncodingInfo, type MotionAudioSupport } from "./audioEncoder";
import { maxMotionAudioBytes, type MotionAudioInput } from "./audioTrack";
import { motionSfxMeta, motionSfxModes, type MotionSfxMode } from "./motionSfxSynth";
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
  onSupportChange,
}: {
  format: "mp4" | "webm";
  value: MotionAudioInput | null;
  disabled: boolean;
  onChange: (next: MotionAudioInput | null) => void;
  /** Informa al diálogo padre si el navegador puede codificar audio en `format` para evitar fallos al exportar. */
  onSupportChange?: (supported: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [support, setSupport] = useState<MotionAudioSupport | null | "checking">("checking");
  const [localError, setLocalError] = useState("");

  /** Detiene cualquier escucha rápida activa y libera su ObjectURL. */
  function stopPreview() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewing(false);
  }

  useEffect(() => () => stopPreview(), []);

  useEffect(() => {
    let active = true;
    setSupport("checking");
    void probeAudioEncodingInfo(format).then((detected) => {
      if (!active) return;
      setSupport(detected);
      onSupportChange?.(detected !== null);
    });
    return () => {
      active = false;
    };
  }, [format, onSupportChange]);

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
      sfx: value?.sfx,
      volume: value?.volume ?? 0.85,
      trimStartSeconds: value?.trimStartSeconds ?? 0,
      fadeInSeconds: value?.fadeInSeconds ?? 0.25,
      fadeOutSeconds: value?.fadeOutSeconds ?? 1.2,
      loop: value?.loop ?? true,
    });
  }

  /** Selecciona un ambiente musical integrado 100 % offline (o lo quita si es vacío). */
  function handlePickPreset(nextPreset: "" | AmbientAudioPreset) {
    stopPreview();
    setLocalError("");
    if (!nextPreset) {
      if (value?.sfx && value.sfx !== "none") onChange({ sfx: value.sfx });
      else if (value?.preset) onChange(null);
      return;
    }
    onChange({
      preset: nextPreset,
      name: ambientAudioPresetMeta[nextPreset].label,
      sfx: value?.sfx,
      volume: value?.volume ?? 0.78,
      fadeInSeconds: value?.fadeInSeconds ?? 0.4,
      fadeOutSeconds: value?.fadeOutSeconds ?? 1.4,
    });
  }

  /** Cambia el modo de micro-sonidos sincronizados (`none`, `sutil` o `pop`) con o sin música. */
  function handlePickSfx(nextSfx: MotionSfxMode) {
    setLocalError("");
    if (nextSfx === "none") {
      if (!value?.preset && !value?.data) onChange(null);
      else onChange({ ...value, sfx: undefined });
      return;
    }
    onChange({ ...(value ?? {}), sfx: nextSfx });
  }

  /** Reproduce una muestra rápida de 4 segundos del ambiente integrado elegido. */
  function togglePresetPreview() {
    if (previewing) {
      stopPreview();
      return;
    }
    if (!value?.preset) return;
    stopPreview();
    const pcm = synthesizeAmbientAudioPcm(value.preset, 4000, {
      volume: value.volume ?? 0.78,
      fadeInSeconds: 0.25,
      fadeOutSeconds: 0.6,
    });
    const wav = encodePcmToWavBytes(pcm);
    const url = URL.createObjectURL(new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }));
    previewUrlRef.current = url;
    const el = new Audio(url);
    previewAudioRef.current = el;
    el.onended = () => stopPreview();
    setPreviewing(true);
    void el.play().catch(() => stopPreview());
  }

  /** Actualiza un ajuste numérico o booleano conservando el archivo o ambiente actual. */
  function patchAudio(patch: Partial<MotionAudioInput>) {
    if (!value) return;
    onChange({ ...value, ...patch });
  }

  const audioUnsupported = support === null;
  const isPreset = Boolean(value?.preset);
  const hasMusic = Boolean(value?.preset || value?.data);
  const sfxMode: MotionSfxMode = value?.sfx ?? "none";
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
        {!hasMusic ? (
          <div className="export-audio-numbers">
            <select
              aria-label="Música integrada sin copyright"
              disabled={disabled || audioUnsupported}
              value=""
              onChange={(event) => handlePickPreset(event.target.value as "" | AmbientAudioPreset)}
            >
              <option value="">Música integrada…</option>
              {ambientAudioPresets.map((preset) => (
                <option key={preset} value={preset}>{ambientAudioPresetMeta[preset].label}</option>
              ))}
            </select>
            <button
              type="button"
              className="export-audio-pick-btn"
              disabled={disabled || audioUnsupported}
              onClick={() => inputRef.current?.click()}
            >
              <Music size={14} aria-hidden="true" />
              <span>Subir MP3 / WAV</span>
            </button>
          </div>
        ) : (
          <div className="export-audio-pill">
            <Music size={13} aria-hidden="true" />
            <span className="export-audio-name" title={value?.name ?? "Audio seleccionado"}>
              {value?.name ?? "Audio seleccionado"}
            </span>
            {isPreset && (
              <button
                type="button"
                className="export-audio-remove-btn"
                disabled={disabled}
                aria-label={previewing ? "Detener muestra de música" : "Escuchar muestra de música"}
                title={previewing ? "Detener muestra" : "Escuchar muestra (4 s)"}
                onClick={togglePresetPreview}
              >
                {previewing ? <Square size={12} aria-hidden="true" /> : <Volume2 size={13} aria-hidden="true" />}
              </button>
            )}
            <button
              type="button"
              className="export-audio-remove-btn"
              disabled={disabled}
              aria-label="Quitar pista de audio"
              title="Quitar pista de audio"
              onClick={() => {
                stopPreview();
                setLocalError("");
                onChange(sfxMode !== "none" ? { sfx: sfxMode } : null);
              }}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {hasMusic && value && (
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
            {!isPreset && (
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
            )}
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
          {!isPreset && (
            <label className="check export-audio-loop">
              <input
                type="checkbox"
                disabled={disabled}
                checked={value.loop !== false}
                onChange={(event) => patchAudio({ loop: event.target.checked })}
              />
              Repetir audio si es más corto que el video
            </label>
          )}
          {codecLabel && (
            <p className="export-audio-codec-hint">
              Códec de audio en este navegador:{" "}
              <strong>{codecLabel}</strong>{" "}
              a 48 kHz estéreo.
            </p>
          )}
        </div>
      )}

      {!audioUnsupported && (
        <div className="export-audio-numbers" style={{ marginTop: "6px" }}>
          <label>
            <span>Micro-sonidos sincronizados (SFX)</span>
            <select
              aria-label="Micro-sonidos sincronizados"
              disabled={disabled}
              value={sfxMode}
              title={motionSfxMeta[sfxMode].hint}
              onChange={(event) => handlePickSfx(event.target.value as MotionSfxMode)}
            >
              {motionSfxModes.map((mode) => (
                <option key={mode} value={mode}>{motionSfxMeta[mode].label}</option>
              ))}
            </select>
          </label>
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
