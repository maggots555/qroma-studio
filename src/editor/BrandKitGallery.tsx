import { useEffect, useRef, useState, type ChangeEvent, type SubmitEvent } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { Dialog } from "./Dialogs";
import type { LayerData } from "./model";
import { assets } from "./storage";
import {
  addBrandAsset,
  addBrandColor,
  addBrandSnippet,
  brandColorTargets,
  removeBrandAsset,
  removeBrandColor,
  removeBrandSnippet,
  type BrandAsset,
  type BrandKitPick,
} from "./brandKit";
import { useBrandKit } from "./useBrandKit";
import "./BrandKitGallery.css";

// La galería organiza los activos locales del usuario: logos, fotos propias, paleta de colores y textos rápidos.
const categories = ["Logos", "Fotos", "Colores", "Textos"] as const;

/**
 * Carga y muestra una miniatura de un recurso guardado en IndexedDB, liberando su URL temporal al desmontar.
 */
function BrandAssetThumb({ asset, isLogo }: { asset: BrandAsset; isLogo: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    void assets.get(asset.id).then((blob) => {
      objectUrl = URL.createObjectURL(blob);
      if (active) setUrl(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset.id]);
  return (
    <span
      className={isLogo ? "brand-kit-logo-preview" : "brand-kit-photo-preview"}
      style={isLogo && asset.previewBg ? { backgroundColor: asset.previewBg } : undefined}
    >
      {url ? <img src={url} alt="" /> : <span className="brand-kit-loading">Cargando…</span>}
    </span>
  );
}

/**
 * Muestra y administra el Brand Kit local guardado en IndexedDB.
 * Permite subir logos y fotos (PNG, WebP o JPG), definir una paleta propia y guardar textos reutilizables.
 */
export function BrandKitGallery({ item, onClose, onPick }: {
  item?: LayerData;
  onClose: () => void;
  onPick: (pick: BrandKitPick) => void;
}) {
  const kit = useBrandKit();
  const [category, setCategory] = useState<(typeof categories)[number]>("Logos");
  const targets = brandColorTargets(item);
  const [target, setTarget] = useState(targets[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [colorLabel, setColorLabel] = useState("");
  const [colorHex, setColorHex] = useState("#2563eb");
  const [logoBg, setLogoBg] = useState("#0f172a");
  const [snippetLabel, setSnippetLabel] = useState("");
  const [snippetText, setSnippetText] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  /** Procesa la subida de un logo o foto PNG/WebP/JPG hacia IndexedDB. */
  async function handleUpload(event: ChangeEvent<HTMLInputElement>, kind: "logo" | "photo") {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await addBrandAsset(file, kind, undefined, kind === "logo" ? logoBg : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el archivo en el kit de marca.");
    } finally {
      setBusy(false);
    }
  }

  /** Agrega un color a la paleta local del usuario. */
  async function handleAddColor(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await addBrandColor(colorLabel, colorHex);
      setColorLabel("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el color.");
    } finally {
      setBusy(false);
    }
  }

  /** Agrega un texto rápido al Brand Kit local. */
  async function handleAddSnippet(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await addBrandSnippet(snippetLabel, snippetText);
      setSnippetLabel("");
      setSnippetText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el texto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Kit de marca" onClose={onClose} wide>
      <div className="brand-kit">
        <p className="brand-kit-intro">
          Guarda tus propios logos, fotos, paleta de colores y textos frecuentes en este navegador.
        </p>
        <div className="segments" role="group" aria-label="Categorías del kit de marca">
          {categories.map((label) => (
            <button key={label} type="button" aria-pressed={category === label} onClick={() => {
              setError("");
              setCategory(label);
            }}>{label}</button>
          ))}
        </div>
        {error && <p className="brand-kit-error" role="alert">{error}</p>}

        {category === "Logos" && (
          <div className="brand-kit-section">
            <div className="brand-kit-toolbar">
              <input
                ref={logoInput}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                hidden
                onChange={(event) => void handleUpload(event, "logo")}
              />
              <button type="button" className="primary" disabled={busy} onClick={() => logoInput.current?.click()}>
                <Upload aria-hidden="true" /> {busy ? "Guardando…" : "Subir logo (PNG, WebP o JPG)"}
              </button>
              <label className="brand-kit-bg-pick">
                Fondo de muestra
                <input type="color" value={logoBg} onChange={(event) => setLogoBg(event.target.value)} />
              </label>
            </div>
            {kit.logos.length === 0 ? (
              <p className="brand-kit-empty">
                Aún no hay logos guardados. Sube tu logotipo en PNG, WebP o JPG para insertarlo en cualquier diseño.
              </p>
            ) : (
              <div className="brand-kit-grid brand-kit-logos">
                {kit.logos.map((asset) => (
                  <div className="brand-kit-card" key={asset.id}>
                    <button type="button" className="brand-kit-pick" onClick={() => onPick({ kind: "logo", asset })}>
                      <BrandAssetThumb asset={asset} isLogo />
                      <span>{asset.label}</span>
                    </button>
                    <button
                      type="button"
                      className="brand-kit-remove"
                      title={`Quitar ${asset.label}`}
                      aria-label={`Quitar ${asset.label}`}
                      onClick={() => void removeBrandAsset("logo", asset.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {category === "Fotos" && (
          <div className="brand-kit-section">
            <div className="brand-kit-toolbar">
              <input
                ref={photoInput}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                hidden
                onChange={(event) => void handleUpload(event, "photo")}
              />
              <button type="button" className="primary" disabled={busy} onClick={() => photoInput.current?.click()}>
                <Upload aria-hidden="true" /> {busy ? "Guardando…" : "Subir foto (PNG, WebP o JPG)"}
              </button>
            </div>
            {kit.photos.length === 0 ? (
              <p className="brand-kit-empty">
                Sube fotografías de productos, texturas o fondos propios para reutilizarlos entre tus plantillas.
              </p>
            ) : (
              <div className="brand-kit-grid brand-kit-photos">
                {kit.photos.map((asset) => (
                  <div className="brand-kit-card" key={asset.id}>
                    <button type="button" className="brand-kit-pick" onClick={() => onPick({ kind: "photo", asset })}>
                      <BrandAssetThumb asset={asset} isLogo={false} />
                      <span>{asset.label}</span>
                    </button>
                    <button
                      type="button"
                      className="brand-kit-remove"
                      title={`Quitar ${asset.label}`}
                      aria-label={`Quitar ${asset.label}`}
                      onClick={() => void removeBrandAsset("photo", asset.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {category === "Colores" && (
          <div className="brand-kit-section">
            <label>
              Aplicar color a
              <select value={target} onChange={(event) => {
                // El destino cambia según la capa seleccionada. Solo se acepta una opción ofrecida por la lista.
                const option = targets.find(({ id }) => id === event.target.value);
                if (option) setTarget(option.id);
              }}>
                {targets.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <form className="brand-kit-form" onSubmit={(event) => void handleAddColor(event)}>
              <input
                type="color"
                aria-label="Elegir color"
                value={colorHex}
                onChange={(event) => setColorHex(event.target.value)}
              />
              <input
                type="text"
                placeholder="Nombre (ej. Primario)"
                maxLength={40}
                value={colorLabel}
                onChange={(event) => setColorLabel(event.target.value)}
              />
              <button type="submit" disabled={busy}>
                <Plus aria-hidden="true" /> Agregar color
              </button>
            </form>
            <div className="brand-kit-colors">
              {kit.colors.map((color) => (
                <div className="brand-kit-color-item" key={color.id}>
                  <button
                    type="button"
                    className="brand-kit-color-pick"
                    onClick={() => onPick({ kind: "color", color, target })}
                  >
                    <span className="brand-kit-swatch" style={{ backgroundColor: color.hex }} aria-hidden="true" />
                    <span>{color.label}<small>{color.hex.toUpperCase()}</small></span>
                  </button>
                  <button
                    type="button"
                    className="brand-kit-remove"
                    title={`Quitar ${color.label}`}
                    aria-label={`Quitar ${color.label}`}
                    onClick={() => void removeBrandColor(color.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {category === "Textos" && (
          <div className="brand-kit-section">
            <form className="brand-kit-snippet-form" onSubmit={(event) => void handleAddSnippet(event)}>
              <input
                type="text"
                placeholder="Etiqueta (ej. Llamada a la acción)"
                maxLength={50}
                value={snippetLabel}
                onChange={(event) => setSnippetLabel(event.target.value)}
              />
              <input
                type="text"
                placeholder="Texto reutilizable (ej. Envío gratis a todo el país)"
                maxLength={300}
                required
                value={snippetText}
                onChange={(event) => setSnippetText(event.target.value)}
              />
              <button type="submit" disabled={busy || !snippetText.trim()}>
                <Plus aria-hidden="true" /> Guardar texto
              </button>
            </form>
            {kit.snippets.length === 0 ? (
              <p className="brand-kit-empty">
                Guarda lemas, avisos o llamadas a la acción para insertarlos con un clic como placas editables.
              </p>
            ) : (
              <div className="brand-kit-snippets">
                {kit.snippets.map((snippet) => (
                  <div className="brand-kit-snippet-item" key={snippet.id}>
                    <button type="button" className="brand-kit-snippet-pick" onClick={() => onPick({ kind: "snippet", snippet })}>
                      <strong>{snippet.label}</strong>
                      <span>{snippet.text}</span>
                    </button>
                    <button
                      type="button"
                      className="brand-kit-remove"
                      title={`Quitar ${snippet.label}`}
                      aria-label={`Quitar ${snippet.label}`}
                      onClick={() => void removeBrandSnippet(snippet.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
