import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { METRICS, metric, shiftColorScale, useSize, hashUnit, fmtSigned, fmtInt, STAGE_SHORT, divergingInterpolator } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';

const ROWS = [
  { key: 3, label: '3+ generations', sub: 'multivoltine' },
  { key: 2, label: '2 generations', sub: 'bivoltine' },
  { key: 1, label: '1 generation', sub: 'univoltine' },
  { key: null, label: 'Unknown', sub: 'not in LepTraits' },
];

export default function TraitScatter({ species, filteredIds, brushIds, setBrushIds, selectedId, hoverId, onSelect, onHover,
  colorBy, setColorBy, mode, stage, P }) {
  const setTip = useTooltip();
  const [ref, { width }] = useSize();
  const [showTable, setShowTable] = useState(false);
  const brushRef = useRef(null);
  const svgRef = useRef(null);
  const height = 540;
  const m = { t: 10, r: 16, b: 40, l: 116 };
  const M = METRICS[colorBy];
  const color = shiftColorScale(P, M.maxAbs);

  const pts = useMemo(() => {
    const withLat = species.filter((s) => s.lat);
    return withLat.map((s) => ({ s, lat: s.lat.median, row: s.traits?.voltN ?? null, j: hashUnit(s.id) }));
  }, [species]);

  const x = useMemo(() => {
    const ext = d3.extent(pts, (p) => p.lat);
    return d3.scaleLinear().domain([Math.floor((ext[0] ?? 25) - 1), Math.ceil((ext[1] ?? 55) + 1)]).range([m.l, width - m.r]);
  }, [pts, width]);
  const y = d3.scaleBand().domain(ROWS.map((r) => String(r.key))).range([m.t, height - m.b]).paddingInner(0.08);
  const placed = useMemo(
    () => pts.map((p) => ({ ...p, px: x(p.lat), py: y(String(p.row)) + y.bandwidth() * (0.12 + 0.76 * p.j) })),
    [pts, x]);
  const delaunay = useMemo(() => d3.Delaunay.from(placed, (p) => p.px, (p) => p.py), [placed]);

  const nearest = (event) => {
    const [mx, my] = d3.pointer(event, svgRef.current);
    const i = delaunay.find(mx, my);
    const p = placed[i];
    if (!p || Math.hypot(p.px - mx, p.py - my) > 14) return null;
    return p;
  };

  // brushing filters the other views
  useEffect(() => {
    if (showTable || !brushRef.current) return undefined;   // table view, no chart
    const g = d3.select(brushRef.current);
    const brush = d3.brush().extent([[m.l, m.t], [width - m.r, height - m.b]])
      .on('end', (event) => {
        if (!event.selection) {
          if (event.sourceEvent) {
            setBrushIds(null);
            const p = nearest(event.sourceEvent);
            if (p) onSelect(p.s.id);
          }
          return;
        }
        const [[x0, y0], [x1, y1]] = event.selection;
        const ids = new Set(placed.filter((p) => p.px >= x0 && p.px <= x1 && p.py >= y0 && p.py <= y1).map((p) => p.s.id));
        setBrushIds(ids);
      });
    g.call(brush);
    g.select('.overlay').style('cursor', 'crosshair');
    brushRef.current.__brushBehavior = brush;
    return () => g.on('.brush', null);
  }, [width, placed, showTable]);
  useEffect(() => {
    if (!brushIds && brushRef.current?.__brushBehavior) d3.select(brushRef.current).call(brushRef.current.__brushBehavior.move, null);
  }, [brushIds]);

  const onMove = (e) => {
    const p = nearest(e);
    onHover(p ? p.s.id : null);
    if (!p) { setTip(null); return; }
    const mt = metric(p.s, mode, stage, colorBy);
    setTip({ x: e.clientX, y: e.clientY, content: (
      <>
        <div className="tv">{p.s.common || p.s.name}</div>
        <div className="tl"><i>{p.s.name}</i> · {p.s.family}</div>
        <div className="tl">Median latitude {p.lat.toFixed(1)}°N · {fmtInt(p.s.count)} observations</div>
        <div className="tl">{M.label}: <b>{mt ? `${fmtSigned(mt.slope)} ${M.unit}` : 'not enough data'}</b></div>
      </>) });
  };

  const sel = placed.find((p) => p.s.id === selectedId);
  const hov = placed.find((p) => p.s.id === hoverId);
  const gradId = `grad-${colorBy}`;
  const interp = divergingInterpolator(P);

  return (
    <div>
      <div className="card-head">
        <div>
          <h2>Where they live, and how many broods</h2>
          <p className="desc">One dot per species, placed by the median latitude of its records and the number of generations it
            has in a year. Colour is its response to spring temperature. Click a dot to look at it, or drag a box to narrow every chart to those species.</p>
        </div>
        <div className="controls">
          <label>Colour{' '}
            <select value={colorBy} onChange={(e) => setColorBy(e.target.value)}>
              {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <span className="seg">
            <button aria-pressed={!showTable} onClick={() => setShowTable(false)}>Chart</button>
            <button aria-pressed={showTable} onClick={() => setShowTable(true)}>Table</button>
          </span>
        </div>
      </div>

      <div className="legend" style={{ marginBottom: 4 }}>
        <span className="gradient-legend">
          <span>{fmtSigned(-M.maxAbs, 0)} earlier</span>
          <svg width={140} height={10}><defs><linearGradient id={gradId}>
            {d3.range(0, 1.01, 0.1).map((t) => <stop key={t} offset={t} stopColor={interp(1 - t)} />)}
          </linearGradient></defs><rect width={140} height={10} fill={`url(#${gradId})`} /></svg>
          <span>{fmtSigned(M.maxAbs, 0)} later ({M.unit})</span>
        </span>
        <span><span className="sw" style={{ background: P.nodata }} />too few {STAGE_SHORT[stage].toLowerCase()} records per year
          to measure ({placed.filter((p) => !metric(p.s, mode, stage, colorBy)).length} of {placed.length} species)</span>
        <span className="note">{M.help}</span>
      </div>

      {showTable ? (
        <SpeciesTable species={species.filter((s) => filteredIds.has(s.id) && (!brushIds || brushIds.has(s.id)))}
          mode={mode} stage={stage} onSelect={onSelect} selectedId={selectedId} />
      ) : (
        <div ref={ref}>
          <svg ref={svgRef} width={width} height={height} onPointerMove={onMove} onPointerLeave={() => { onHover(null); setTip(null); }}
            role="img" aria-label="Scatter plot of species by latitude and generations per year">
            {x.ticks(8).map((t) => (
              <g key={t}>
                <line className="gridline" x1={x(t)} x2={x(t)} y1={m.t} y2={height - m.b} />
                <text x={x(t)} y={height - m.b + 15} textAnchor="middle" className="axis">{t}°</text>
              </g>
            ))}
            <text x={(m.l + width - m.r) / 2} y={height - 6} textAnchor="middle">Median latitude of records, °N</text>
            {ROWS.map((r) => (
              <g key={String(r.key)}>
                <line x1={m.l} x2={width - m.r} y1={y(String(r.key)) + y.bandwidth()} y2={y(String(r.key)) + y.bandwidth()} stroke={P.axis} />
                <text x={m.l - 10} y={y(String(r.key)) + y.bandwidth() / 2} textAnchor="end" className="title-text">{r.label}</text>
                <text x={m.l - 10} y={y(String(r.key)) + y.bandwidth() / 2 + 14} textAnchor="end">{r.sub}</text>
              </g>
            ))}
            {sel && sel.s.lat && (
              <line x1={x(sel.s.lat.p10)} x2={x(sel.s.lat.p90)} y1={sel.py} y2={sel.py} stroke={P.ink} strokeWidth={2} strokeLinecap="round" opacity={0.5} />
            )}
            {placed.map((p) => {
              const active = filteredIds.has(p.s.id) && (!brushIds || brushIds.has(p.s.id));
              const mt = metric(p.s, mode, stage, colorBy);
              return (
                <circle key={p.s.id} className={`dot${p.s.id === hoverId ? ' is-hover' : ''}`} cx={p.px} cy={p.py} r={4.5}
                  fill={color(mt ? mt.slope : null)} stroke={P.surface} strokeWidth={1.5} opacity={active ? 1 : 0.12} />
              );
            })}
            {hov && hov !== sel && <text x={hov.px + 10} y={hov.py - 8} pointerEvents="none">{hov.s.common || hov.s.name}</text>}
            {sel && (
              <g pointerEvents="none">
                <circle cx={sel.px} cy={sel.py} r={8} fill="none" stroke={P.ink} strokeWidth={2} />
                <text x={sel.px + 11} y={sel.py - 8} className="title-text">{sel.s.common || sel.s.name}</text>
              </g>
            )}
            <g ref={brushRef} />
          </svg>
          {sel && <div className="note">Line through the selected species spans the 10th–90th percentile of its observation latitudes.</div>}
        </div>
      )}
    </div>
  );
}

function SpeciesTable({ species, mode, stage, onSelect, selectedId }) {
  const [sort, setSort] = useState({ k: 'count', dir: -1 });
  const rows = species.map((s) => ({
    s, name: s.common || s.name, family: s.family, lat: s.lat?.median ?? null, volt: s.traits?.voltN ?? null,
    sens: metric(s, mode, stage, 'sensOnset')?.slope ?? null, trend: metric(s, mode, stage, 'trendOnset')?.slope ?? null,
    count: s.count,
  }));
  rows.sort((a, b) => {
    const va = a[sort.k], vb = b[sort.k];
    if (va == null) return 1; if (vb == null) return -1;
    return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
  });
  const th = (k, label, num) => (
    <th className={num ? 'num' : ''} style={{ cursor: 'pointer' }}
      onClick={() => setSort((s) => ({ k, dir: s.k === k ? -s.dir : (num ? -1 : 1) }))}>
      {label}{sort.k === k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
    </th>
  );
  return (
    <div className="table-wrap">
      <table className="data">
        <thead><tr>{th('name', 'Species')}{th('family', 'Family')}{th('lat', 'Median lat', 1)}{th('volt', 'Generations', 1)}
          {th('sens', `${STAGE_SHORT[stage]} onset days/°C`, 1)}{th('trend', 'Days/decade', 1)}{th('count', 'Observations', 1)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.s.id} onClick={() => onSelect(r.s.id)} className={r.s.id === selectedId ? 'sel' : ''}>
              <td>{r.name}</td><td>{r.family}</td>
              <td className="num">{r.lat?.toFixed(1) ?? '—'}</td><td className="num">{r.volt ? (r.volt === 3 ? '3+' : r.volt) : '—'}</td>
              <td className="num">{fmtSigned(r.sens)}</td><td className="num">{fmtSigned(r.trend)}</td><td className="num">{fmtInt(r.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
