import { useMemo } from 'react';
import * as d3 from 'd3';
import { STAGE_KEYS, STAGE_SHORT, MONTHS, MONTH_START_DOY, stageShade, weeklyQuantile, doyLabel, weekLabel, useSize,
  range, fmtInt } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';
import MAP from '../../public/map/north_america.json';

const LABEL_W = 178, STRIP = 12, GAP = 2, THRESH = 10, TOP = 22, ROW_GAP = 30, THUMB_W = 82;

// add up weekly counts over years (divided by the all-butterfly counts if corrected)
export function pooled(detail, effort, band, stage, years, mode) {
  const out = new Array(52).fill(0);
  let n = 0;
  const ys = detail?.years?.[band]?.[stage];
  if (!ys) return { w: out, n };
  for (const y of years) {
    const a = ys[y];
    if (!a) continue;
    const base = effort?.[band]?.[stage]?.[y];
    for (let i = 0; i < 52; i++) {
      n += a[i];
      if (mode === 'corr') out[i] += base && base[i] ? a[i] / base[i] : 0;
      else out[i] += a[i];
    }
  }
  return { w: out, n };
}

export default function LatitudeView({ sp, detail, climate, meta, mode, effort, P, theme }) {
  const setTip = useTooltip();
  const [ref, { width }] = useSize();
  const bands = [...meta.bands].reverse();
  const mapW = Math.max(200, width - LABEL_W - 8);   // width of the week grid
  const cellW = mapW / 52;
  const bandH = STAGE_KEYS.length * (STRIP + GAP) - GAP;
  const rowH = bandH + ROW_GAP;
  const rowTop = (i) => TOP + ROW_GAP - 8 + i * rowH;
  const height = TOP + bands.length * rowH + 4;
  // small locator map per band. the map png is equidistant cylindrical so latitude is linear in y
  const kx = Math.cos((MAP.standardParallel * Math.PI) / 180);
  const thumbH = (THUMB_W * (MAP.north - MAP.south)) / ((MAP.east - MAP.west) * kx);
  const yThumb = (lat) => ((MAP.north - Math.min(MAP.north, Math.max(MAP.south, lat))) / (MAP.north - MAP.south)) * thumbH;
  const all = range(meta.years[0], meta.years[1]);
  const early = range(...meta.early), late = range(...meta.late);

  const model = useMemo(() => {
    if (!detail) return null;
    return bands.map((b) => {
      const clim = climate[b.key].weeklyClim;
      const warm = clim.findIndex((t) => t >= THRESH);
      return {
        b, warm, clim,
        stages: STAGE_KEYS.map((k) => {
          const p = pooled(detail, effort, b.key, k, all, mode);
          const e = pooled(detail, effort, b.key, k, early, mode);
          const l = pooled(detail, effort, b.key, k, late, mode);
          const mx = d3.max(p.w) || 0;
          return {
            k, n: p.n, v: p.n >= 10 && mx > 0 ? p.w.map((x) => x / mx) : null,
            medE: e.n >= 10 ? weeklyQuantile(e.w, 0.5) : null,
            medL: l.n >= 10 ? weeklyQuantile(l.w, 0.5) : null,
          };
        }),
      };
    });
  }, [detail, effort, mode, climate]);

  const xDoy = (doy) => LABEL_W + ((doy - 1) / 7) * cellW;

  return (
    <div>
      <div className="card-head">
        <div>
          <h2>North to south{sp && <>: <span className="who">{sp.common || sp.name}</span></>}</h2>
          <p className="desc">The same calendar split into four latitude bands, north at the top. The small map beside each band
            shows which part of the continent it covers. Open and filled circles mark the middle week in {meta.early.join('–')} and{' '}
            {meta.late.join('–')}. The dashed line is the week a band usually reaches {THRESH} °C.</p>
        </div>
      </div>
      <div className="legend" style={{ marginBottom: 4 }}>
        {STAGE_KEYS.map((k) => <span key={k}><span className="sw" style={{ background: P[k] }} />{STAGE_SHORT[k]}</span>)}
        <span>○ median {meta.early.join('–')}</span><span>● median {meta.late.join('–')}</span>
        <span><span className="ln" style={{ borderColor: P.ink2, borderTopStyle: 'dashed', borderTopWidth: 1 }} />first week ≥ {THRESH} °C</span>
      </div>
      <div ref={ref}>
        {!model ? <div className="empty">{sp ? 'Loading…' : 'Select a species.'}</div> : (
          <svg width={width} height={height} role="img" aria-label="Life-cycle calendar by latitude band, months left to right">
            {MONTHS.map((mo, i) => (
              <g key={mo}>
                <line x1={xDoy(MONTH_START_DOY[i])} x2={xDoy(MONTH_START_DOY[i])} y1={TOP - 4} y2={height - 2}
                  stroke={P.ink} strokeOpacity={0.08} />
                <text x={xDoy(MONTH_START_DOY[i]) + 3} y={12} className="axis">{mo}</text>
              </g>
            ))}
            {model.map((band, bi) => {
              const y0 = rowTop(bi);
              const adult = band.stages[3];
              const ty = y0 + bandH / 2 - thumbH / 2;
              const hiTop = yThumb(band.b.nelat), hiBot = yThumb(band.b.swlat);
              const clipId = `thumb-${band.b.key}`;
              return (
                <g key={band.b.key}>
                  <g transform={`translate(1,${ty})`} pointerEvents="none">
                    <clipPath id={clipId}><rect width={THUMB_W} height={thumbH} rx={2} /></clipPath>
                    <g clipPath={`url(#${clipId})`}>
                      <rect width={THUMB_W} height={thumbH} fill={P.surface} />
                      <image href={`map/north_america_${theme}.png`} width={THUMB_W} height={thumbH} preserveAspectRatio="none"
                        style={{ filter: theme === 'dark' ? 'brightness(1.6) contrast(1.4)' : 'brightness(0.82) contrast(1.9)' }} />
                      <rect y={hiTop} width={THUMB_W} height={hiBot - hiTop} fill={P.adult} opacity={0.35} />
                    </g>
                    <rect y={hiTop} width={THUMB_W} height={hiBot - hiTop} fill="none" stroke={P.ink} strokeWidth={1.2} />
                    <rect width={THUMB_W} height={thumbH} fill="none" stroke={P.axis} />
                  </g>
                  <g transform={`translate(${THUMB_W + 10},${y0 + bandH / 2 - 8})`}>
                    <text x={0} y={0} className="title-text">{band.b.label.split(' (')[0]}</text>
                    <text x={0} y={15} className="axis">{band.b.swlat}°{band.b.nelat < 60 ? `–${band.b.nelat}°N` : 'N+'}</text>
                    <text x={0} y={29} className="axis">{fmtInt(adult.n)} adults</text>
                  </g>
                  <g transform={`translate(0,${y0})`}>
                    {band.stages.map((st, si) => {
                      const sy = si * (STRIP + GAP);
                      return (
                        <g key={st.k}>
                          <rect x={LABEL_W} y={sy} width={mapW} height={STRIP} fill={P.surface2} />
                          {st.v ? st.v.map((t, w) => (t > 0 ? (
                            <rect key={w} className="cell" x={LABEL_W + w * cellW} y={sy} width={Math.max(1, cellW - 1)} height={STRIP}
                              fill={stageShade(P, st.k, t)}
                              onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                                <>
                                  <div className="tv">{Math.round(t * 100)}% of peak week</div>
                                  <div className="tl"><span className="key" style={{ borderColor: P[st.k] }} />{STAGE_SHORT[st.k]} · {weekLabel(w)}</div>
                                  <div className="tl">{band.b.label} · normal temperature {band.clim[w]?.toFixed(1)} °C</div>
                                </>) })}
                              onPointerLeave={() => setTip(null)} />
                          ) : null)) : null}
                          {st.medE != null && <circle cx={xDoy(st.medE)} cy={sy + STRIP / 2} r={3.5} fill={P.surface} stroke={P.ink} strokeWidth={1.5} pointerEvents="none" />}
                          {st.medL != null && <circle cx={xDoy(st.medL)} cy={sy + STRIP / 2} r={3.5} fill={P.ink} stroke={P.surface} strokeWidth={1} pointerEvents="none" />}
                        </g>
                      );
                    })}
                    {band.warm >= 0 && (
                      <g pointerEvents="none">
                        <line x1={LABEL_W + band.warm * cellW} x2={LABEL_W + band.warm * cellW} y1={-4} y2={bandH + 3}
                          stroke={P.ink} strokeDasharray="3 2" />
                        <text x={LABEL_W + band.warm * cellW + 3} y={-3} style={{ fontSize: 10, fill: P.ink }}>
                          ≥{THRESH} °C {doyLabel(band.warm * 7 + 1)}</text>
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {model && (
        <div className="note">
          {mode === 'corr' ? 'Counts divided by all butterfly records in the same band, week and year.' : 'Raw counts.'} Strips with fewer
          than 10 records are left empty. Locator maps: Natural Earth, equidistant cylindrical projection, {MAP.south}–{MAP.north}°N
          (the northern band continues past the map edge).
        </div>
      )}
    </div>
  );
}
