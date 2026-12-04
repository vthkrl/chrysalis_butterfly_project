import { useMemo } from 'react';
import * as d3 from 'd3';
import { STAGE_KEYS, STAGE_SHORT, MONTHS, MONTH_START_DOY, stageShade, weeklyQuantile, doyLabel, weekLabel, useSize,
  range, fmtInt } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';
import MAP from '../../public/map/north_america.json';

const LABEL_W = 150, STRIP = 9, GAP = 2, THRESH = 10, TOP = 22;

/** Pool weekly counts over years; in effort-corrected mode each year's week is divided by all-butterfly effort. */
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
  const mapW = Math.max(200, width - LABEL_W - 8);
  const cellW = mapW / 52;
  const bandH = STAGE_KEYS.length * (STRIP + GAP) - GAP;
  // Scale-accurate map: equidistant cylindrical, so latitude is linear in y and the
  // aspect ratio follows from the map bounds and its standard parallel.
  const kx = Math.cos((MAP.standardParallel * Math.PI) / 180);
  const mapH = (mapW * (MAP.north - MAP.south)) / ((MAP.east - MAP.west) * kx);
  const yLat = (lat) => TOP + ((MAP.north - Math.min(MAP.north, Math.max(MAP.south, lat))) / (MAP.north - MAP.south)) * mapH;
  const height = TOP + mapH + 6;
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
  const boundaries = [...new Set(meta.bands.flatMap((b) => [b.swlat, b.nelat]))]
    .filter((l) => l > MAP.south && l < MAP.north);

  return (
    <div>
      <div className="card-head">
        <div>
          <h2>North to south{sp && <>: <span className="who">{sp.common || sp.name}</span></>}</h2>
          <p className="desc">The same calendar split into four latitude bands, drawn over a map at true latitude, so each band sits
            where it is on the continent. Open and filled circles mark the middle week in {meta.early.join('–')} and{' '}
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
          <svg width={width} height={height} role="img" aria-label="Life-cycle calendar by latitude band over a map of North America">
            <image href={`map/north_america_${theme}.png`} x={LABEL_W} y={TOP} width={mapW} height={mapH}
              preserveAspectRatio="none" opacity={0.95} />
            {MONTHS.map((mo, i) => (
              <g key={mo}>
                <line x1={xDoy(MONTH_START_DOY[i])} x2={xDoy(MONTH_START_DOY[i])} y1={TOP - 4} y2={TOP + mapH}
                  stroke={P.ink} strokeOpacity={0.07} />
                <text x={xDoy(MONTH_START_DOY[i]) + 3} y={12} className="axis">{mo}</text>
              </g>
            ))}
            {boundaries.map((lat) => (
              <g key={lat}>
                <line x1={0} x2={LABEL_W + mapW} y1={yLat(lat)} y2={yLat(lat)} stroke={P.ink2} strokeOpacity={0.55} />
                <text x={LABEL_W - 6} y={yLat(lat) - 4} textAnchor="end" className="axis" style={{ fontSize: 10.5 }}>{lat}°N</text>
              </g>
            ))}
            <rect x={LABEL_W} y={TOP} width={mapW} height={mapH} fill="none" stroke={P.axis} />
            {model.map((band) => {
              const top = yLat(band.b.nelat), bot = yLat(band.b.swlat);
              const y0 = (top + bot) / 2 - bandH / 2;
              const adult = band.stages[3];
              return (
                <g key={band.b.key}>
                  <g transform={`translate(0,${top + 4})`}>
                    <text x={0} y={11} className="title-text">{band.b.label.split(' (')[0]}</text>
                    <text x={0} y={25} className="axis">{fmtInt(adult.n)} adult records</text>
                  </g>
                  <g transform={`translate(0,${y0})`}>
                    {band.stages.map((st, si) => {
                      const sy = si * (STRIP + GAP);
                      return (
                        <g key={st.k}>
                          <rect x={LABEL_W} y={sy} width={mapW} height={STRIP} fill={P.surface} opacity={0.55} />
                          {st.v ? st.v.map((t, w) => (t > 0 ? (
                            <rect key={w} className="cell" x={LABEL_W + w * cellW} y={sy} width={Math.max(1, cellW - 1)} height={STRIP}
                              fill={stageShade(P, st.k, t)}
                              onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                                <>
                                  <div className="tv">{Math.round(t * 100)}% of peak</div>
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
          than 10 records are left empty. Map: Natural Earth, equidistant cylindrical projection, {MAP.south}–{MAP.north}°N to scale
          (the northern band continues past the map edge). Up and down is latitude; left to right is longitude on the map but weeks on the strips.
        </div>
      )}
    </div>
  );
}
