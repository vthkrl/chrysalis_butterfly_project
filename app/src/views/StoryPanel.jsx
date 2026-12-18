import { useMemo } from 'react';
import * as d3 from 'd3';
import { metric, fmtSigned, shiftColorScale, tempColorScale, useSize, STAGE_SHORT } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';

export default function StoryPanel({ data, species, mode, stage, P }) {
  const setTip = useTooltip();
  const meta = data.meta;
  const vals = species
    .map((s) => ({ s, m: metric(s, mode, stage, 'sensOnset') }))
    .filter((d) => d.m && d.m.n >= meta.minYears);
  const slopes = vals.map((d) => d.m.slope);
  const med = slopes.length ? d3.median(slopes) : null;
  const pctEarlier = slopes.length ? (100 * slopes.filter((v) => v < 0).length) / slopes.length : null;
  const sig = vals.filter((d) => d.m.slope + 1.96 * d.m.se < 0).length;
  const sigLater = vals.filter((d) => d.m.slope - 1.96 * d.m.se > 0).length;
  const medTrendOf = (md) => d3.median(species.map((s) => metric(s, md, stage, 'trendOnset'))
    .filter((m) => m && m.n >= meta.minYears), (m) => m.slope) ?? null;
  const medTrend = medTrendOf(mode);
  const medTrendOther = medTrendOf(mode === 'corr' ? 'raw' : 'corr');
  const ci = useMemo(() => bootstrap(slopes), [slopes.join(',')]);
  // at 95%, about 2.5% would come out significant each way by chance
  const chance = Math.round(slopes.length * 0.025);

  const noun = { egg: 'eggs', larva: 'caterpillars', pupa: 'chrysalises', adult: 'adults' }[stage];
  const dir = med != null && med <= 0 ? 'earlier' : 'later';

  return (
    <section className="lede" id="overview">
      <div>
        {med == null ? (
          <p>There are not enough records of {noun} to measure a response to spring temperature.</p>
        ) : (
          <p>
            In years with a warmer spring, the first {noun} turn up {dir === 'earlier' ? 'sooner' : 'later'}. Of the {species.length} species
            shown, <span className="n">{slopes.length}</span> have enough records year by year to measure this. Across them, {noun} appeared a
            median of <span className="n">{Math.abs(med).toFixed(1)} days {dir}</span> for each extra degree of March to May warmth
            {ci && <span className="ci"> (95% interval {fmtRange(ci.med, dir)})</span>}.
            {' '}<span className="n">{pctEarlier.toFixed(0)}%</span> of those species moved earlier
            {ci && <span className="ci"> ({ci.pct[0].toFixed(0)}–{ci.pct[1].toFixed(0)}%)</span>}. {sig} moved clearly earlier
            and {sigLater} clearly later, where chance alone would give about {chance} each way.
          </p>
        )}
        <div className="aside">
          “First” is the date by which 10% of a year’s records were made, compared within latitude bands, {meta.years[0]}–{meta.years[1]}.
          “Enough records” is at least {meta.minYears} band-years with {meta.minN}+ records; other species show grey.
          Intervals: species resampled 1,000 times. Median trend: {fmtSigned(medTrend)} days per decade.
        </div>
        <div className="aside bias">
          <b>Observer bias.</b> iNaturalist observers grew sharply over these years and go out more on warm days.{' '}
          {mode === 'corr'
            ? <>So counts are divided by all butterfly records from the same band, week and year. Uncorrected, the median trend
              is {fmtSigned(medTrendOther)} days per decade: same direction, smaller.</>
            : <>Counts are raw here; with the effort correction the median trend is {fmtSigned(medTrendOther)} days per decade.</>}
        </div>
      </div>
        <SensitivityHistogram vals={vals} P={P} setTip={setTip} />
        <SpringAnomalies climate={data.climate} meta={meta} P={P} setTip={setTip} />
    </section>
  );
}

// resample species 1000x for 95% intervals on the median and % earlier (seeded so it doesn't jump around)
function bootstrap(slopes, reps = 1000) {
  const n = slopes.length;
  if (n < 10) return null;
  const rand = d3.randomLcg(42);
  const meds = [], pcts = [];
  const s = new Array(n);
  for (let r = 0; r < reps; r++) {
    let neg = 0;
    for (let i = 0; i < n; i++) { s[i] = slopes[Math.floor(rand() * n)]; if (s[i] < 0) neg++; }
    meds.push(d3.median(s)); pcts.push((100 * neg) / n);
  }
  const q = (a) => { a.sort(d3.ascending); return [d3.quantile(a, 0.025), d3.quantile(a, 0.975)]; };
  return { med: q(meds), pct: q(pcts) };
}

function fmtRange([lo, hi], dir) {
  // flip sign so it matches the sentence ("2.5 days earlier")
  const a = dir === 'earlier' ? [-hi, -lo] : [lo, hi];
  if (a[0] < 0) return `${fmtSigned(-a[0])} ${dir === 'earlier' ? 'later' : 'earlier'} to ${a[1].toFixed(1)} days ${dir}`;
  return `${a[0].toFixed(1)}–${a[1].toFixed(1)} days`;
}

function SensitivityHistogram({ vals, P, setTip }) {
  const [ref, { width }] = useSize();
  const height = 170, m = { t: 18, r: 8, b: 30, l: 34 };
  const lim = 20;
  const x = d3.scaleLinear().domain([-lim, lim]).range([m.l, width - m.r]);
  const bins = d3.bin().domain([-lim, lim]).thresholds(d3.range(-lim, lim + 0.01, 2))(
    vals.map((d) => Math.max(-lim + 0.01, Math.min(lim - 0.01, d.m.slope))));
  const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length) || 1]).nice().range([height - m.b, m.t]);
  const color = shiftColorScale(P, 10);
  const bw = Math.max(1, x(bins[0]?.x1 ?? 2) - x(bins[0]?.x0 ?? 0) - 2);
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg width={width} height={height} role="img" aria-label="Histogram of species temperature sensitivities">
        <text x={m.l} y={11} className="title-text">Days earlier or later per +1 °C, by species</text>
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line className="gridline" x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} />
            <text x={m.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{t}</text>
          </g>
        ))}
        <g className="hov-group">
        {bins.map((b, i) => {
          const h = y(0) - y(b.length);
          const mid = (b.x0 + b.x1) / 2;
          return (
            <path key={i} fill={color(mid)}
              d={roundedTop(x(b.x0) + 1, y(b.length), bw, h, Math.min(4, h))}
              onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                <><div className="tv">{b.length} species</div><div className="tl">{fmtSigned(b.x0, 0)} to {fmtSigned(b.x1, 0)} days / °C</div></>) })}
              onPointerLeave={() => setTip(null)} />
          );
        })}
        </g>
        <line x1={x(0)} x2={x(0)} y1={m.t} y2={height - m.b} stroke={P.ink2} strokeWidth={1} />
        <line x1={m.l} x2={width - m.r} y1={y(0)} y2={y(0)} stroke={P.axis} />
        {[-20, -10, 0, 10, 20].map((t) => (
          <text key={t} x={x(t)} y={height - m.b + 14} textAnchor="middle" className="axis">{t === 0 ? '0' : fmtSigned(t, 0)}</text>
        ))}
        <text x={m.l} y={height - 2}>earlier</text>
        <text x={width - m.r} y={height - 2} textAnchor="end">later</text>
      </svg>
    </div>
  );
}

function roundedTop(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function SpringAnomalies({ climate, meta, P, setTip }) {
  const [ref, { width }] = useSize();
  const bands = [...meta.bands].reverse(); // north at top
  const rowH = 36, m = { t: 18, r: 8, b: 18, l: 128 };
  const height = m.t + rowH * bands.length + m.b;
  const years = d3.range(1991, meta.years[1] + 1);
  const x = d3.scaleBand().domain(years).range([m.l, width - m.r]).paddingInner(0.15);
  const maxAbs = 3;
  const y = d3.scaleLinear().domain([-maxAbs, maxAbs]).range([rowH / 2 - 2, -rowH / 2 + 2]);
  const color = tempColorScale(P, 2.5);
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg width={width} height={height} role="img" aria-label="Spring temperature anomaly by latitude band">
        <text x={m.l} y={11} className="title-text">Spring temperature vs the {meta.climateBaseline.join('–')} average</text>
        <rect x={x(meta.years[0])} y={m.t - 2} width={x(meta.years[1]) + x.bandwidth() - x(meta.years[0])}
          height={rowH * bands.length + 4} fill={P.surface2} />
        {bands.map((b, i) => {
          const cy = m.t + i * rowH + rowH / 2;
          const anom = climate[b.key].springAnom;
          return (
            <g key={b.key} transform={`translate(0,${cy})`}>
              <text x={0} y={4}>{b.label}</text>
              <line x1={m.l} x2={width - m.r} y1={0} y2={0} stroke={P.axis} />
              <g className="hov-group">
              {years.map((yr) => {
                const v = anom[yr];
                if (v == null) return null;
                const y0 = y(0), y1 = y(Math.max(-maxAbs, Math.min(maxAbs, v)));
                return (
                  <rect key={yr} x={x(yr)} width={x.bandwidth()} y={Math.min(y0, y1)} height={Math.max(1, Math.abs(y1 - y0))}
                    fill={color(v)} rx={1}
                    onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                      <><div className="tv">{fmtSigned(v)} °C</div><div className="tl">{b.label}, spring {yr}</div></>) })}
                    onPointerLeave={() => setTip(null)} />
                );
              })}
              </g>
            </g>
          );
        })}
        {[1991, 2001, meta.years[0], meta.years[1]].map((yr) => (
          <text key={yr} x={x(yr) + x.bandwidth() / 2} y={height - 4} textAnchor="middle" className="axis">{yr}</text>
        ))}
      </svg>
      <div className="note">March to May means from ERA5. Shaded years are covered by the iNaturalist records.</div>
    </div>
  );
}
