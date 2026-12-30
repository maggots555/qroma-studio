import {
  SlidersHorizontal,
  ChevronDown,
  Scan,
  RefreshCw,
  Image as ImageIcon,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
} from "lucide-react";
import { DesignFields, TextEffectFields } from "./DesignFields";
import type { DocumentMotion } from "./documentMotion";
import { PaletteFields } from "./PaletteFields";
import { SpeakerNotesFields } from "./SpeakerNotesFields";
import type { PaletteAgreement, TemplateDocument } from "./model";
import { BlendField } from "./BlendField";
import { ClipFields } from "./ClipFields";
import { acceptsLayerBlend } from "./layerBlend";
import { acceptsLayerMotion } from "./layerMotion";
import { MotionChoreographyFields } from "./MotionChoreographyFields";
import { MotionFields } from "./MotionFields";
import { ShapeShadowField } from "./ShapeShadowField";
import { ShapeBlurField } from "./ShapeBlurField";
import { BackdropBlurField } from "./BackdropBlurField";
import { acceptsShapeShadow, defaultShapeShadowColor } from "./shapeShadow";
import { TextGradientFields } from "./TextGradientFields";
import { hasTextGradient } from "./textGradient";
import { hasBrandArtwork, techDesignOf } from "./designs";
import { canAdjustPiecePhoto, kindNames, layerTextLimit, type LayerData } from "./model";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadImage } from "./Scene";
import { AnchorFields } from "./AnchorFields";
import { BrandColorChoices } from "./BrandColorChoices";
import { ConnectorFields } from "./ConnectorFields";
import { isConnector } from "./connectors";
import { SelectionLayout } from "./SelectionLayout";
import { TransformFields } from "./TransformFields";
import { PhotoCropFields } from "./PhotoCropFields";
import { PhotoSamplePicker } from "./PhotoSamplePicker";
import { PhotoRetouchFields } from "./PhotoRetouchFields";
import { TypographyFields } from "./TypographyFields";
import { BadgeFillFields } from "./BadgeFillFields";
import { WordStyleFields } from "./WordStyleFields";
import { acceptsWordStyles } from "./wordStyles";
import { useBrandKit } from "./useBrandKit";
import type { LayerLayoutAction } from "./layerLayout";

/** Carga la miniatura del recurso seleccionado y muestra un icono mientras no haya imagen disponible. */
export function AssetThumb({ id }: { id: string | null }) {
  const [src, set] = useState("");
  useEffect(() => {
    let live = true;
    set("");
    if (id)
      loadImage(id)
        .then((im) => {
          if (live) {
            const c = document.createElement("canvas");
            const s = 90 / Math.max(im.width, im.height);
            c.width = Math.max(1, Math.round(im.width * s));
            c.height = Math.max(1, Math.round(im.height * s));
            c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
            set(c.toDataURL());
          }
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  return src ? <img alt="" src={src} /> : <ImageIcon size={20} />;
}
/** Agrupa controles bajo un encabezado que se puede abrir o cerrar. */
function Section({
  name,
  children,
  defaultOpen = true,
}: {
  name: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="section" open={defaultOpen}>
      <summary>
        {name}
        <ChevronDown size={14} />
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}
/** Muestra texto, fotos por familia y ajustes de encuadre. Producción usa los campos que autorizó la plantilla. */
export function ContentFields({
  item: l,
  patch,
  upload,
  design = false,
}: {
  item: LayerData;
  patch: (p: Partial<LayerData>) => void;
  upload: () => void;
  design?: boolean;
}) {
  const brand = hasBrandArtwork(l);
  const photo = l.kind === "photo" || (l.kind === "logo" && !brand);
  const text = l.kind === "text" || l.kind === "badge" || brand;
  const kit = useBrandKit();
  return (
    <>
      {(design || l.editable.includes("text")) && text && (
          <label>
            {design ? (brand ? "Texto de la marca" : "Contenido") : "Texto"}
            <textarea
              aria-label={design ? (brand ? "Texto de la marca" : "Contenido") : l.name}
              maxLength={layerTextLimit}
              value={l.text}
              onChange={(e) => patch({ text: e.target.value })}
            />
          </label>
        )}
      {photo && (design || l.editable.includes("asset")) && (
        <>
          {design && l.kind === "photo" && (
            <PhotoSamplePicker
              key={l.id}
              assetId={l.assetId}
              kitPhotos={kit.photos}
              onPick={(chosen) => {
                // Los retoques y la máscara pertenecen a la foto anterior. El marco y su encuadre se conservan.
                patch({ assetId: chosen, maskId: null, enhanced: false, reflection: false, contactShadow: 0 });
              }}
            />
          )}
          <div className="asset-card">
            <span className="thumb">
              <AssetThumb id={l.assetId} />
            </span>
            <span>{l.assetId ? "Imagen actual" : "Sin imagen"}</span>
          </div>
          <button className="full" onClick={upload}>
            <RefreshCw size={15} />
            Reemplazar imagen
          </button>
        </>
      )}
      {photo && (design || l.editable.includes("crop")) && (
        <PhotoCropFields item={l} patch={patch} />
      )}
    </>
  );
}

/** Permite ajustar la transparencia de la capa con un porcentaje entre 0 y 100. */
function OpacityField({ value, change }: { value: number; change: (opacity: number) => void }) {
  // El control usa porcentajes para mostrar la opacidad que el documento guarda entre 0 y 1.
  const percent = Math.round(value * 100);
  return (
    <>
      <div className="range-title">
        <span>Opacidad</span>
        <span>{percent} %</span>
      </div>
      <input
        aria-label="Opacidad"
        type="range"
        min={0}
        max={100}
        value={percent}
        onChange={(e) => change(+e.target.value / 100)}
      />
    </>
  );
}

/**
 * Permite a Diseño configurar la capa seleccionada, incluido qué podrá modificar Producción.
 * Cuando la capa está bloqueada, ofrece desbloquearla antes de editar sus propiedades.
 * Ofrece estilos, espaciado, contorno y sombra para las capas con texto dibujado, y formato por palabra para texto y distintivos.
 * Muestra la caja sugerida cuando se encoge una capa de texto.
 * Al seleccionar varias capas, muestra alineación y distribución o las propiedades de un grupo guardado.
 * El conector se edita por sus dos extremos y el grosor de la línea.
 */
export function Inspector({
  item: l,
  fontsReady,
  layers,
  group,
  savedGroup,
  change,
  patchLayers,
  unlock,
  upload,
  retouch,
  document,
  onPalette,
  onNotes,
  onMotion,
}: {
  item?: LayerData;
  document?: TemplateDocument;
  onPalette?: (palette: PaletteAgreement | null) => void;
  onNotes?: (notes: string | null) => void;
  onMotion?: (motion: DocumentMotion | null) => void;
  fontsReady: boolean;
  layers?: readonly LayerData[];
  group?: { count: number; arrange: (action: LayerLayoutAction) => void; selectedLayers?: readonly LayerData[] };
  savedGroup?: { id: string; content: React.ReactNode };
  change: (p: Partial<LayerData>) => void;
  patchLayers?: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
  unlock: () => void;
  upload: () => void;
  retouch: () => void;
}) {
  const brand = l && hasBrandArtwork(l);
  const photo = l?.kind === "photo" || (l?.kind === "logo" && !brand);
  const text = l?.kind === "text" || l?.kind === "badge" || brand;
  // El trazo de un patrón y el texto usan la tinta. Las formas y los fondos usan el relleno.
  const usesInk = text || Boolean(l && techDesignOf(l.style));
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [l?.id, group?.count, savedGroup?.id]);
  return (
    <aside
      ref={panel}
      id="editor-inspector"
      className="inspector"
      aria-labelledby="inspector-heading"
    >
      <div className="panel-heading">
        <h2 id="inspector-heading" tabIndex={-1}>
          Propiedades
        </h2>
        <SlidersHorizontal size={16} />
      </div>
      {document && onPalette && <PaletteFields doc={document} onChange={onPalette} />}
      {document && onNotes && <SpeakerNotesFields doc={document} onChange={onNotes} />}
      {document && patchLayers && <MotionChoreographyFields doc={document} patchLayers={patchLayers} onDocMotion={onMotion} />}
      {savedGroup ? savedGroup.content : group ? (
        <SelectionLayout
          count={group.count}
          onArrange={group.arrange}
          selectedLayers={group.selectedLayers}
          layers={layers}
          fontsReady={fontsReady}
          patchLayers={patchLayers}
        />
      ) : !l ? (
        <div className="empty">
          <Scan />
          Selecciona una capa en el lienzo o en la lista de capas.
        </div>
      ) : (
        <>
          {l.locked && (
            <div className="locked-layer">
              <span>
                <LockKeyhole size={15} /> Capa bloqueada
              </span>
              <button onClick={unlock} aria-label="Desbloquear capa">
                <LockKeyholeOpen /> Desbloquear
              </button>
            </div>
          )}
          <fieldset
            className="layer-properties"
            key={l.id}
            disabled={l.locked}
            aria-label="Propiedades de la capa"
          >
            <div className="selected-name">
              <span className="selected-icon">
                {photo ? <ImageIcon /> : <Layers />}
              </span>
              <div>
                <input
                  aria-label="Nombre de la capa"
                  maxLength={160}
                  value={l.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
                <small>{kindNames[l.kind]}</small>
              </div>
            </div>
            {(photo || text) && (
              <Section name={l.kind === "logo" ? "Logo" : photo ? "Imagen" : "Texto"}>
                {l.kind === "logo" && <DesignFields item={l} change={change} palette={document?.palette} />}
                <ContentFields item={l} patch={change} upload={upload} design />
                {text && l.style !== "wordmark" && <TypographyFields item={l} fontsReady={fontsReady} change={change} />}
                {photo && l.assetId && (
                  <PhotoRetouchFields item={l} patch={change} retouch={retouch} palette={document?.palette} />
                )}
              </Section>
            )}
            {acceptsWordStyles(l) && (
              <Section name="Estilo por palabra" defaultOpen={false}>
                <WordStyleFields item={l} change={change} palette={document?.palette} />
              </Section>
            )}
            {text && !l.assetId && (
              <Section name="Contorno y sombra" defaultOpen={false}>
                <TextEffectFields item={l} change={change} palette={document?.palette} />
              </Section>
            )}
            <Section name="Apariencia">
              {l.kind !== "logo" && (
                <DesignFields
                  item={l}
                  change={change}
                  patchLayers={patchLayers}
                  palette={document?.palette}
                  layers={layers}
                  fontsReady={fontsReady}
                />
              )}
              <OpacityField value={l.opacity} change={(opacity) => change({ opacity })} />
              {acceptsLayerBlend(l) && (
                <BlendField value={l.blend} onChange={(blend) => change({ blend })} />
              )}
              <ClipFields item={l} layers={layers} onChange={(clipTo) => change({ clipTo })} />
              {acceptsShapeShadow(l) && (
                <ShapeShadowField
                  value={l.shapeShadow ?? 0}
                  color={l.design?.shapeShadowColor ?? defaultShapeShadowColor}
                  style={l.design?.shadowStyle ?? "soft"}
                  palette={document?.palette}
                  onChange={(shapeShadow) => change({ shapeShadow })}
                  onColor={(shapeShadowColor) => change({ design: { ...l.design, shapeShadowColor } })}
                  onStyle={(shadowStyle) => change({ design: { ...l.design, shadowStyle } })}
                />
              )}
              <ShapeBlurField item={l} change={change} />
              <BackdropBlurField item={l} change={change} />
              {!photo && !l.assetId && l.kind !== "background" && (
                <>
                  <label className="color-line">
                    {hasTextGradient(l) ? "Color inicial" : "Color"}
                    <input
                      type="color"
                      value={usesInk ? l.ink : l.color}
                      onChange={(e) =>
                        change(
                          usesInk
                            ? { ink: e.target.value }
                            : { color: e.target.value, assetId: null, maskId: null },
                        )
                      }
                    />
                  </label>
                  <BrandColorChoices
                    value={usesInk ? l.ink : l.color}
                    palette={document?.palette}
                    onPick={(hex) => change(
                      usesInk
                        ? { ink: hex }
                        : { color: hex, assetId: null, maskId: null },
                    )}
                  />
                </>
              )}
              <TextGradientFields item={l} change={change} palette={document?.palette} />
              {l.kind === "badge" && <BadgeFillFields item={l} change={change} palette={document?.palette} />}
            </Section>
            {isConnector(l) ? <Section name="Extremos del conector">
              <ConnectorFields key={l.id} item={l} layers={layers ?? []} change={change} palette={document?.palette} />
            </Section> : <Section name="Transformación" defaultOpen={!photo && !text}>
              <TransformFields item={l} patch={change} />
              {layers && (
                <AnchorFields item={l} layers={layers} onMove={(position) => change(position)} />
              )}
            </Section>}
            {acceptsLayerMotion(l) && (
              <Section name="Animación" defaultOpen={Boolean(l.motion)}>
                <MotionFields item={l} docMotion={document?.motion} change={change} />
              </Section>
            )}
            {(photo || text) && (
              <Section name="Permisos en producción" defaultOpen={false}>
                {(photo ? (["asset", "crop"] as const) : (["text"] as const)).map(
                  (key) => (
                    <label className="check" key={key}>
                      <input
                        type="checkbox"
                        checked={l.editable.includes(key)}
                        onChange={(e) =>
                          change({
                            editable: e.target.checked
                              ? [...l.editable, key]
                              : l.editable.filter((v) => v !== key),
                          })
                        }
                      />
                      {
                        {
                          asset: "Permitir reemplazar imagen",
                          crop: l.kind === "photo" ? "Permitir ajustar y retocar foto" : "Permitir reencuadrar",
                          text: "Permitir cambiar texto",
                        }[key]
                      }
                    </label>
                  ),
                )}
              </Section>
            )}
          </fieldset>
        </>
      )}
    </aside>
  );
}

/** Construye el identificador que permite enfocar el campo de una pieza desde la lista de capas. */
export function pieceFieldId(id: string) {
  return "piece-field-" + id;
}

/** Presenta a Producción los campos autorizados por capa, incluidos los ajustes completos de foto cuando tiene permiso. */
export function PieceInspector({
  layers,
  patch,
  upload,
  retouch,
}: {
  layers: LayerData[];
  patch: (id: string, change: Partial<LayerData>) => void;
  upload: (id: string) => void;
  retouch: (id: string) => void;
}) {
  const editable = layers.filter((l) => l.editable.length);
  return (
    <aside id="editor-inspector" className="inspector" aria-labelledby="inspector-heading">
      <div className="panel-heading">
        <h2 id="inspector-heading">Editar anuncio</h2>
        <SlidersHorizontal size={17} />
      </div>
      {editable.map((layer) => (
        <section
          id={pieceFieldId(layer.id)}
          className="section piece-field"
          key={layer.id}
          tabIndex={-1}
          aria-labelledby={pieceFieldId(layer.id) + "-heading"}
        >
          <h3 id={pieceFieldId(layer.id) + "-heading"}>{layer.name}</h3>
          <div className="section-body">
            <ContentFields
              item={layer}
              patch={(p) => patch(layer.id, p)}
              upload={() => upload(layer.id)}
            />
            {/* Usamos los mismos controles de Diseño para que el ajuste de la foto se comporte igual en la pieza. */}
            {canAdjustPiecePhoto(layer) && (
              <>
                {layer.assetId && (
                  <PhotoRetouchFields
                    item={layer}
                    patch={(change) => patch(layer.id, change)}
                    retouch={() => retouch(layer.id)}
                  />
                )}
                <OpacityField value={layer.opacity} change={(opacity) => patch(layer.id, { opacity })} />
                <TransformFields item={layer} patch={(change) => patch(layer.id, change)} />
              </>
            )}
          </div>
        </section>
      ))}
      {!editable.length && (
        <p className="empty">Esta plantilla tiene todos sus campos fijos.</p>
      )}
    </aside>
  );
}
