import { useMemo, useState } from 'react';
import * as d3 from 'd3';
import { STAGE_SHORT, MONTHS, MONTH_START_DOY, stageShade, doyLabel, weekLabel, useSize, range, fmtInt, fmtSigned,
  tempColorScale, ols, metric } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';

const LABEL_W = 40, RIGHT_W = 92, ROW = 15;

function weeklyFor(detail, effort, band, stage, year, mode, bandKeys) {
  const keys = band === 'all' ? bandKeys : [band];
  const cnt = new Array(52).fill(0), base = new Array(52).fill(0);
  let n = 0;
  for (const b of keys) {
    const a = detail?.years?.[b]?.[stage]?.[year];
    const e = effort?.[b]?.[stage]?.[year];
    for (let i = 0; i < 52; i++) {
      if (a) { cnt[i] += a[i]; n += a[i]; }
      if (e) base[i] += e[i];
    }
  }
  const w = mode === 'corr' ? cnt.map((v, i) => (base[i] ? v / base[i] : 0)) : cnt;
  return { w, n };
}

export default function YearsView({ sp, detail, climate, meta, mode, stage, effort, P }) {
  const setTip = useTooltip();
  const [band, setBand] = useState('all');
  const [which, setWhich] = useState(0); // 0 onset (10th pct), 1 median (50th pct)
  const [ref, { width }] = useSize();
  const years = range(meta.years[0], meta.years[1]);
  const bandKeys = meta.bands.map((b) => b.key);
  const tColor = tempColorScale(P, 2);

  const rows = useMemo(() => {
    if (!detail) return null;
    const py = detail.perYear?.[mode]?.[stage]?.[band] ?? {};
    return years.map((y) => {
      const { w, n } = weeklyFor(detail, effort, band, stage, y, mode, bandKeys);
      const mx = d3.max(w) || 0;
      const m = py[y];
      const t = band === 'all' ? (m?.t ?? null) : climate[band].springAnom[y];
      return { y, n, v: mx > 0 ? w.map((x) => x / mx) : null, q: m ? m.q : null, t, ok: !!m };
    });
  }, [detail, effort, band, stage, mode, climate]);

  const heatW = Math.max(200, width - LABEL_W - RIGHT_W);
  const cellW = heatW / 52;
  const heatH = years.length * ROW;
  const xDoy = (doy) => LABEL_W + ((doy - 1) / 7) * cellW;

  const pts = rows ? rows.filter((r) => r.ok && r.t != null).map((r) => ({ x: r.t, y: r.q[which], year: r.y, n: r.n })) : [];
  const fit = ols(pts);
  const pooledM = sp ? metric(sp, mode, stage, which === 0 ? 'sensOnset' : 'sensPeak') : null;
  const trendM = sp ? metric(sp, mode, stage, which === 0 ? 'trendOnset' : 'trendPeak') : null;
  const bandLabel = band === 'all' ? 'all latitudes' : meta.bands.find((b) => b.key === band).label;
  const qName = which === 0 ? 'onset (10% of records)' : 'median date (half of the records)';

  return (
    <div>
      <div className="card-head">
        <div>
          <h2>Year by year{sp && <>: <span className="who">{sp.common || sp.name}</span></>}</h2>
          <p className="desc">One row per year. The line follows the {qName}; the column on the right is how warm that spring
            was. Underneath, the same dates against spring temperature. A line sloping down means earlier in warm years.
            {which === 1 && ' For species with several broods a year, the median date can fall in a quiet spell between broods.'}</p>
        </div>
        <div className="controls">
          <select value={band} onChange={(e) => setBand(e.target.value)} aria-label="Latitude band">
            <option value="all">All latitudes</option>
            {meta.bands.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
          </select>
          <span className="seg">
            <button aria-pressed={which === 0} onClick={() => setWhich(0)}>Onset</button>
            <button aria-pressed={which === 1} onClick={() => setWhich(1)}>Median</button>
          </span>
        </div>
      </div>
      <div ref={ref}>
        {!rows ? <div className="empty">{sp ? 'Loading…' : 'Select a species.'}</div> : (
          <>
            <svg width={width} height={heatH + 34} role="img" aria-label="Calendar by year with spring temperature">
              {MONTHS.map((mo, i) => (
                <g key={mo}>
                  <line className="gridline" x1={xDoy(MONTH_START_DOY[i])} x2={xDoy(MONTH_START_DOY[i])} y1={16} y2={16 + heatH} />
                  <text x={xDoy(MONTH_START_DOY[i]) + 2} y={11} className="axis">{mo}</text>
                </g>
              ))}
              <text x={LABEL_W + heatW + 8} y={11} className="axis">Spring °C</text>
              <text x={LABEL_W + heatW + 62} y={11} className="axis">n</text>
              <g transform="translate(0,16)">
                {rows.map((r, i) => (
                  <g key={r.y} transform={`translate(0,${i * ROW})`} opacity={r.ok ? 1 : 0.45}>
                    <text x={LABEL_W - 6} y={ROW / 2 + 4} textAnchor="end" className="axis">{r.y}</text>
                    {r.v ? r.v.map((t, w) => (
                      <rect key={w} className="cell" x={LABEL_W + w * cellW} y={1} width={Math.max(1, cellW - 1)} height={ROW - 2} fill={stageShade(P, stage, t)}
                        onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                          <><div className="tv">{Math.round(t * 100)}% of {r.y} peak week</div>
                            <div className="tl"><span className="key" style={{ borderColor: P[stage] }} />{STAGE_SHORT[stage]} · {weekLabel(w)}, {r.y}</div>
                            {r.q && <div className="tl">{r.y} onset {doyLabel(r.q[0])} · median {doyLabel(r.q[1])}</div>}</>) })}
                        onPointerLeave={() => setTip(null)} />
                    )) : <rect x={LABEL_W} y={1} width={heatW} height={ROW - 2} fill="none" stroke={P.grid} />}
                    <rect x={LABEL_W + heatW + 8} y={1} width={46} height={ROW - 2} fill={r.t == null ? P.empty : tColor(r.t)} />
                    <text x={LABEL_W + heatW + 31} y={ROW / 2 + 4} textAnchor="middle"
                      style={{ fill: r.t != null && Math.abs(r.t) > 1.2 ? '#ffffff' : P.ink, fontSize: 10.5 }}>
                      {r.t == null ? '—' : fmtSigned(r.t)}</text>
                    <text x={LABEL_W + heatW + 60} y={ROW / 2 + 4} className="axis" style={{ fontSize: 10 }}>{r.n >= 1000 ? `${(r.n / 1000).toFixed(1)}k` : r.n}</text>
                  </g>
                ))}
                <path fill="none" stroke={P.ink} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none"
                  d={d3.line().defined((r) => r.ok).x((r) => xDoy(r.q?.[which] ?? 1)).y((r, i) => rows.indexOf(r) * ROW + ROW / 2)(rows)} />
                {rows.filter((r) => r.ok).map((r) => (
                  <circle key={r.y} cx={xDoy(r.q[which])} cy={rows.indexOf(r) * ROW + ROW / 2} r={3.5} fill={P.ink} stroke={P.surface} strokeWidth={1.5} pointerEvents="none" />
                ))}
              </g>
              <text x={LABEL_W} y={heatH + 30} className="note" style={{ fill: P.muted }}>
                Pale rows have fewer than {meta.minN} records.
              </text>
            </svg>
            <TempScatter pts={pts} fit={fit} P={P} width={width} setTip={setTip} which={which} tColor={tColor} />
            <div className="legend" style={{ marginTop: 4, display: 'block' }}>
              {fit ? (
                <span><b>{fmtSigned(fit.slope)} days per +1 °C</b> (± {fit.se.toFixed(1)} SE, {fit.n} years, {bandLabel}). </span>
              ) : <span>Not enough years with ≥ {meta.minN} records to fit a line. </span>}
              {pooledM && <span>Band-adjusted estimate used in the overview: {fmtSigned(pooledM.slope)} ± {pooledM.se} days/°C ({pooledM.n} band-years). </span>}
              {trendM && <span>Trend: {fmtSigned(trendM.slope)} ± {trendM.se} days/decade.</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TempScatter({ pts, fit, P, width, setTip, which, tColor }) {
  const height = 210, m = { t: 12, r: 14, b: 34, l: 58 };
  if (!pts.length) return null;
  const xExt = d3.extent(pts, (p) => p.x);
  const x = d3.scaleLinear().domain([Math.min(-1, xExt[0] - 0.3), Math.max(1, xExt[1] + 0.3)]).range([m.l, width - m.r]);
  const yExt = d3.extent(pts, (p) => p.y);
  const y = d3.scaleLinear().domain([yExt[0] - 7, yExt[1] + 7]).nice().range([height - m.b, m.t]);
  const extremes = new Set([d3.least(pts, (p) => p.x)?.year, d3.greatest(pts, (p) => p.x)?.year]);
  return (
    <svg width={width} height={height} role="img" aria-label="Phenology date against spring temperature anomaly">
      {y.ticks(5).map((t) => (
        <g key={t}>
          <line className="gridline" x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} />
          <text x={m.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{doyLabel(t)}</text>
        </g>
      ))}
      {x.ticks(6).map((t) => (
        <text key={t} x={x(t)} y={height - m.b + 15} textAnchor="middle" className="axis">{t === 0 ? '0' : fmtSigned(t, 1)}</text>
      ))}
      <line x1={x(0)} x2={x(0)} y1={m.t} y2={height - m.b} stroke={P.axis} />
      <text x={(m.l + width - m.r) / 2} y={height - 4} textAnchor="middle">Spring temperature relative to the 1991–2020 average, °C</text>
      <text x={12} y={(m.t + height - m.b) / 2} transform={`rotate(-90 12 ${(m.t + height - m.b) / 2})`} textAnchor="middle">
        {which === 0 ? 'Onset date' : 'Median date'}</text>
      {fit && (
        <line x1={x.range()[0]} x2={x.range()[1]} stroke={P.ink2} strokeWidth={2} strokeLinecap="round"
          y1={y(fit.intercept + fit.slope * x.domain()[0])} y2={y(fit.intercept + fit.slope * x.domain()[1])} />
      )}
      {pts.map((p) => (
        <g key={p.year} className="pt">
          <circle className="dot" cx={x(p.x)} cy={y(p.y)} r={5} fill={tColor(p.x)} stroke={P.surface} strokeWidth={2} />
          {extremes.has(p.year) && <text x={x(p.x) + 8} y={y(p.y) + 4}>{p.year}</text>}
          <circle cx={x(p.x)} cy={y(p.y)} r={12} fill="transparent"
            onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
              <><div className="tv">{doyLabel(p.y)}</div><div className="tl">{p.year} · spring {fmtSigned(p.x)} °C · {fmtInt(p.n)} records</div></>) })}
            onPointerLeave={() => setTip(null)} />
        </g>
      ))}
    </svg>
  );
}
