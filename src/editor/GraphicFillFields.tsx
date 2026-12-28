import { BrandColorChoices } from "./BrandColorChoices";
import { BorderGradientField } from "./BorderGradientField";
import { ChartFields } from "./ChartFields";
import { ChartFootnoteField } from "./ChartFootnoteField";
import { isDonutChartStyle } from "./chartGeometry";
import { DesignRange } from "./DesignFields";
import { acceptsBadgeBorder, badgeBorderDashes, badgeBorderDashLabels, badgeBorderLimits, type BadgeBorderDash } from "./badgeBorder";
import {
  acceptsCardAccentBar, accentBarLimits, accentBarSideLabels, accentBarSides, defaultAccentBarWidth, type AccentBarSide,
} from "./cardAccentBar";
import { defaultGradientEnd, designLimits, gradientAngleOf } from "./designs";
import { acceptsBadgeGradient } from "./gradientFill";
import { acceptsHandDrawn } from "./handDrawnBorder";
import type { LayerData, PaletteAgreement } from "./model";
import {
  defaultProgress, defaultProgressBarCut, defaultProgressSegments, defaultTrackColor, isProgressBarStyle, progressBarLimits,
} from "./progressBarGeometry";
import { QrCodeFields } from "./QrCodeFields";
import { DimensionLineFields } from "./DimensionLineFields";
import { RatingStarsFields } from "./RatingStarsFields";
import { TableFields } from "./TableFields";
import { TimelineFields } from "./TimelineFields";

/**
 * Controles del inspector para relleno degradado, borde sólido/discontinuo y ajustes de barra de progreso
 * en capas de tipo `graphic`. Vive como componente hermano para mantener `DesignFields.tsx` esbelto.
 */
export function GraphicFillFields({ item, change, palette }: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const { design } = item;
  const gradientAvailable = acceptsBadgeGradient(item);
  const gradient = gradientAvailable && design?.gradientFill === true;
  const endColor = design?.endColor ?? defaultGradientEnd;
  const borderAvailable = acceptsBadgeBorder(item);
  const borderWidth = design?.badgeBorderWidth ?? 0;
  const borderColor = design?.badgeBorderColor ?? item.ink;
  const isBar = isProgressBarStyle(item.style);
  const trackColor = design?.trackColor ?? defaultTrackColor;

  return <>
    {isBar && <>
      <DesignRange
        label="Progreso"
        {...progressBarLimits.progress}
        value={design?.progress ?? defaultProgress}
        unit=" %"
        onChange={(progress) => change({ design: { ...design, progress } })}
      />
      <DesignRange
        label="Segmentos"
        {...progressBarLimits.segments}
        value={design?.segments ?? defaultProgressSegments}
        onChange={(segments) => change({ design: { ...design, segments } })}
      />
      {(design?.segments ?? defaultProgressSegments) >= 2 && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.activeSegmentColor)}
              onChange={(event) => {
                const { activeSegmentColor: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, activeSegmentColor: item.color }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Resaltar segmento activo
          </label>
          {design?.activeSegmentColor && (
            <>
              <label className="color-line">
                Color del segmento activo
                <input
                  type="color"
                  aria-label="Color del segmento activo"
                  value={design.activeSegmentColor}
                  onChange={(event) => change({ design: { ...design, activeSegmentColor: event.target.value } })}
                />
              </label>
              <BrandColorChoices
                value={design.activeSegmentColor}
                palette={palette}
                onPick={(activeSegmentColor) => change({ design: { ...design, activeSegmentColor } })}
              />
            </>
          )}
        </>
      )}
      <label className="color-line">
        Color de pista
        <input type="color" aria-label="Color de pista" value={trackColor}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })} />
      </label>
      <BrandColorChoices value={trackColor} palette={palette}
        onPick={(nextTrack) => change({ design: { ...design, trackColor: nextTrack } })} />
      <DesignRange
        label="Esquinas redondeadas"
        min={0}
        max={designLimits.frameCut.max}
        value={design?.frameCut ?? defaultProgressBarCut}
        unit=" %"
        onChange={(frameCut) => change({ design: { ...design, frameCut } })}
      />
    </>}
    <QrCodeFields item={item} change={change} palette={palette} />
    <DimensionLineFields item={item} change={change} palette={palette} />
    <RatingStarsFields item={item} change={change} palette={palette} />
    <TimelineFields item={item} change={change} palette={palette} />
    <TableFields item={item} change={change} palette={palette} />
    <ChartFields item={item} change={change} palette={palette} />
    <ChartFootnoteField item={item} change={change} />
    {acceptsCardAccentBar(item) && (
      <>
        <label>
          Franja de acento
          <select
            aria-label="Franja de acento de la tarjeta"
            value={design?.accentBarSide ?? ""}
            onChange={(event) => {
              const raw = event.target.value;
              const { accentBarSide: _s, accentBarWidth: _w, accentBarColor: _c, accentBarEndColor: _e, ...rest } = design ?? {};
              if (!raw) {
                change({ design: Object.keys(rest).length ? rest : undefined });
                return;
              }
              const side = raw as AccentBarSide;
              change({
                design: {
                  ...rest,
                  accentBarSide: side,
                  accentBarWidth: design?.accentBarWidth ?? defaultAccentBarWidth,
                  ...(design?.accentBarColor ? { accentBarColor: design.accentBarColor } : {}),
                  ...(design?.accentBarEndColor ? { accentBarEndColor: design.accentBarEndColor } : {}),
                },
              });
            }}
          >
            <option value="">Ninguna</option>
            {accentBarSides.map((side) => (
              <option key={side} value={side}>{accentBarSideLabels[side]}</option>
            ))}
          </select>
        </label>
        {design?.accentBarSide && (
          <>
            <DesignRange
              label="Grosor de franja"
              {...accentBarLimits}
              value={design.accentBarWidth ?? defaultAccentBarWidth}
              unit=" px"
              onChange={(accentBarWidth) => change({ design: { ...design, accentBarWidth } })}
            />
            <label className="color-line">
              Color de franja
              <input
                type="color"
                aria-label="Color de franja de acento"
                value={design.accentBarColor ?? design.badgeBorderColor ?? item.ink}
                onChange={(event) => change({ design: { ...design, accentBarColor: event.target.value } })}
              />
            </label>
            <BrandColorChoices
              value={design.accentBarColor ?? design.badgeBorderColor ?? item.ink}
              palette={palette}
              onPick={(accentBarColor) => change({ design: { ...design, accentBarColor } })}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(design.accentBarEndColor)}
                onChange={(event) => {
                  const { accentBarEndColor: _end, ...rest } = design;
                  change({
                    design: event.target.checked
                      ? { ...rest, accentBarEndColor: palette?.colors[1] ?? "#2dd4bf" }
                      : (Object.keys(rest).length ? rest : undefined),
                  });
                }}
              />
              Degradado en franja
            </label>
            {design.accentBarEndColor && (
              <>
                <label className="color-line">
                  Color final de franja
                  <input
                    type="color"
                    aria-label="Color final de franja de acento"
                    value={design.accentBarEndColor}
                    onChange={(event) => change({ design: { ...design, accentBarEndColor: event.target.value } })}
                  />
                </label>
                <BrandColorChoices
                  value={design.accentBarEndColor}
                  palette={palette}
                  onPick={(accentBarEndColor) => change({ design: { ...design, accentBarEndColor } })}
                />
              </>
            )}
          </>
        )}
      </>
    )}
    {gradientAvailable && <>
      <label>
        Relleno de la forma
        <select aria-label="Relleno de la forma" value={gradient ? "gradient" : "solid"}
          onChange={(event) => change({ design: { ...design, gradientFill: event.target.value === "gradient" } })}>
          <option value="solid">Sólido</option>
          <option value="gradient">Degradado</option>
        </select>
      </label>
      {gradient && <>
        <label className="color-line">
          Color final
          <input type="color" aria-label="Color final" value={endColor}
            onChange={(event) => change({ design: { ...design, endColor: event.target.value } })} />
        </label>
        <BrandColorChoices value={endColor} palette={palette}
          onPick={(nextEnd) => change({ design: { ...design, endColor: nextEnd } })} />
        <DesignRange
          label="Ángulo del degradado"
          {...designLimits.angle}
          value={Math.round(gradientAngleOf(item))}
          unit="°"
          onChange={(angle) => change({ design: { ...design, angle } })}
        />
      </>}
    </>}
    {acceptsHandDrawn(item) && (
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.handDrawn)}
          onChange={(event) => {
            const { handDrawn: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? { ...rest, handDrawn: true }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
        Borde hecho a mano
      </label>
    )}
    {borderAvailable && <>
      <DesignRange
        label="Grosor del borde"
        {...badgeBorderLimits}
        step={0.5}
        value={borderWidth}
        unit=" px"
        onChange={(badgeBorderWidth) => change({ design: { ...design, badgeBorderWidth } })}
      />
      {borderWidth > 0 && <>
        <label className="color-line">
          Color del borde
          <input type="color" aria-label="Color del borde" value={borderColor}
            onChange={(event) => change({ design: { ...design, badgeBorderColor: event.target.value } })} />
        </label>
        <BrandColorChoices value={borderColor} palette={palette}
          onPick={(badgeBorderColor) => change({ design: { ...design, badgeBorderColor } })} />
        {/* En donutChart, ChartFields ya expone `design.angle` ("Ángulo inicial"), evitando duplicar el deslizador. */}
        <BorderGradientField item={item} change={change} palette={palette} showAngle={!gradient && !isDonutChartStyle(item.style)} />
        <label>
          Estilo del borde
          <select aria-label="Estilo del borde" value={design?.badgeBorderDash ?? "solid"}
            onChange={(event) => change({ design: { ...design, badgeBorderDash: event.target.value as BadgeBorderDash } })}>
            {badgeBorderDashes.map((dash) => <option key={dash} value={dash}>{badgeBorderDashLabels[dash]}</option>)}
          </select>
        </label>
      </>}
    </>}
  </>;
}
