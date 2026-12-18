import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { STAGE_KEYS, STAGE_SHORT, MONTHS, MONTH_START_DOY, stageShade, weekLabel, weeklyQuantile, doyLabel, metric,
  useSize, divergingInterpolator, fmtSigned, fmtInt, METRICS } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';

const LABEL_W = 210;
const STRIP = 8, GAP = 2, ROW_PAD = 8;
const ROW_H = STAGE_KEYS.length * STRIP + (STAGE_KEYS.length - 1) * GAP + ROW_PAD * 2;
const VIEW_MAX = 760;   // same as .calendar-scroll max-height

function normSum(a) {
  const s = d3.sum(a);
  return s ? a.map((v) => v / s) : null;
}

export default function LifeCycleCalendar({ species, selectedId, hoverId, onSelect, onHover, mode, stage, meta, P, theme }) {
  const setTip = useTooltip();
  const [ref, { width }] = useSize();
  const canvasRef = useRef(null);
  const scrollRef = useRef(null);
  const [period, setPeriod] = useState('all');
  const [sortBy, setSortBy] = useState('lat');
  const [showFlight, setShowFlight] = useState(true);
  const cellW = Math.max(2, (width - LABEL_W - 8) / 52);
  const interp = divergingInterpolator(P);

  const rows = useMemo(() => {
    const r = species.map((s) => {
      const adult = s.cal[mode]?.all?.adult;
      return { s, onset: adult ? weeklyQuantile(adult, 0.1) : null };
    });
    const key = {
      lat: (d) => d.s.lat?.median ?? 999,
      onset: (d) => d.onset ?? 999,
      sens: (d) => metric(d.s, mode, stage, 'sensOnset')?.slope ?? 999,
      trend: (d) => metric(d.s, mode, stage, 'trendOnset')?.slope ?? 999,
      count: (d) => -d.s.count,
      name: (d) => (d.s.common || d.s.name).toLowerCase(),
    }[sortBy];
    return r.sort((a, b) => d3.ascending(key(a), key(b)));
  }, [species, sortBy, mode, stage]);

  // cell values: {stage: [52]} in 0..1 (period modes) or -1..1 (shift)
  const cellValues = useMemo(() => rows.map(({ s }) => {
    const out = {};
    for (const k of STAGE_KEYS) {
      if (period === 'shift') {
        const e = s.cal[mode]?.early?.[k], l = s.cal[mode]?.late?.[k];
        if (!e || !l) { out[k] = null; continue; }
        const ne = normSum(e), nl = normSum(l);
        const d = nl.map((v, i) => v - ne[i]);
        const mx = d3.max(d, Math.abs) || 1;
        out[k] = d.map((v) => v / mx);
      } else {
        const c = s.cal[mode]?.[period]?.[k];
        out[k] = c ? c.map((v) => v / 100) : null;
      }
    }
    return out;
  }), [rows, period, mode]);

  const height = rows.length * ROW_H;
  const viewH = Math.min(height, VIEW_MAX);
  const [scrollTop, setScrollTop] = useState(0);

  // only draw the rows on screen. with 726 rows the full canvas got too tall and came out blank
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(width * dpr);
    cv.height = Math.round(Math.max(1, viewH) * dpr);
    cv.style.width = `${width}px`;
    cv.style.height = `${viewH}px`;
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, viewH);
    ctx.textBaseline = 'middle';
    // month gridlines
    ctx.fillStyle = P.grid;
    for (const doy of MONTH_START_DOY) ctx.fillRect(LABEL_W + ((doy - 1) / 7) * cellW, 0, 1, viewH);

    const first = Math.max(0, Math.floor(scrollTop / ROW_H));
    const last = Math.min(rows.length - 1, Math.ceil((scrollTop + viewH) / ROW_H));
    for (let i = first; i <= last; i++) {
      const { s } = rows[i];
      const y0 = i * ROW_H - scrollTop;
      const isSel = s.id === selectedId, isHov = s.id === hoverId;
      if (isSel || isHov) {
        ctx.fillStyle = P.surface2;
        ctx.fillRect(0, y0, width, ROW_H);
      }
      ctx.font = `${isSel ? 700 : 400} 13px "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
      ctx.fillStyle = isSel ? P.ink : P.ink2;
      const label = s.common || s.name;
      ctx.fillText(label.length > 30 ? `${label.slice(0, 29)}…` : label, 6, y0 + ROW_H / 2);
      const vals = cellValues[i];
      STAGE_KEYS.forEach((k, si) => {
        const sy = y0 + ROW_PAD + si * (STRIP + GAP);
        const v = vals[k];
        if (!v) {
          ctx.fillStyle = P.empty;
          ctx.fillRect(LABEL_W, sy, cellW * 52, STRIP);
          return;
        }
        for (let w = 0; w < 52; w++) {
          const t = v[w];
          ctx.fillStyle = period === 'shift' ? interp(0.5 + t / 2) : stageShade(P, k, t);
          ctx.fillRect(LABEL_W + w * cellW, sy, Math.max(1, cellW - 0.5), STRIP);
        }
      });
      // field guide flight months (LepTraits)
      if (showFlight && s.traits?.flightMonths) {
        const fy = y0 + ROW_PAD + 3 * (STRIP + GAP) + STRIP + 1;
        ctx.fillStyle = P.ink;
        s.traits.flightMonths.forEach((on, mi) => {
          if (on !== 1) return;
          const a = LABEL_W + ((MONTH_START_DOY[mi] - 1) / 7) * cellW;
          const b = LABEL_W + ((mi === 11 ? 365 : MONTH_START_DOY[mi + 1] - 1) / 7) * cellW;
          ctx.fillRect(a, fy, Math.max(1, b - a - 1), 1.6);
        });
      }
    }
  }, [rows, cellValues, width, viewH, scrollTop, cellW, selectedId, hoverId, P, period, showFlight]);

  // scroll to the species when it's picked somewhere else
  useEffect(() => {
    const i = rows.findIndex((r) => r.s.id === selectedId);
    const el = scrollRef.current;
    if (i < 0 || !el) return;
    const top = i * ROW_H;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - ROW_H) el.scrollTop = top - el.clientHeight / 3;
  }, [selectedId]);

  const hit = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top + scrollTop;
    const i = Math.floor(y / ROW_H);
    if (i < 0 || i >= rows.length) return null;
    const inner = y - i * ROW_H - ROW_PAD;
    const si = Math.max(0, Math.min(3, Math.floor(inner / (STRIP + GAP))));
    const w = x >= LABEL_W ? Math.min(51, Math.floor((x - LABEL_W) / cellW)) : null;
    return { i, row: rows[i], stage: STAGE_KEYS[si], w };
  };

  const onMove = (e) => {
    const h = hit(e);
    if (!h) { onHover(null); setTip(null); return; }
    onHover(h.row.s.id);
    const s = h.row.s;
    if (h.w == null) {
      setTip({ x: e.clientX, y: e.clientY, content: (
        <><div className="tv">{s.common || s.name}</div><div className="tl"><i>{s.name}</i></div>
          <div className="tl">Click to open in the detail views</div></>) });
      return;
    }
    const v = cellValues[h.i][h.stage];
    const n = s.n[period === 'shift' ? 'late' : period]?.[h.stage];
    let body;
    if (!v) body = <div className="tl">Too few {STAGE_SHORT[h.stage].toLowerCase()} records in this period</div>;
    else if (period === 'shift') {
      const e1 = s.cal[mode].early[h.stage], l1 = s.cal[mode].late[h.stage];
      body = (
        <>
          <div className="tv">{v[h.w] > 0.05 ? 'More common recently' : v[h.w] < -0.05 ? 'Less common recently' : 'No change'}</div>
          <div className="tl">Median week {meta.early.join('–')}: {doyLabel(weeklyQuantile(e1, 0.5))}</div>
          <div className="tl">Median week {meta.late.join('–')}: {doyLabel(weeklyQuantile(l1, 0.5))}</div>
        </>);
    } else body = <><div className="tv">{Math.round(v[h.w] * 100)}% of peak week</div><div className="tl">{fmtInt(n ?? 0)} records in period</div></>;
    setTip({ x: e.clientX, y: e.clientY, content: (
      <>
        {body}
        <div className="tl"><span className="key" style={{ borderColor: P[h.stage] }} />{STAGE_SHORT[h.stage]} · {weekLabel(h.w)}</div>
        <div className="tl">{s.common || s.name}</div>
      </>) });
  };

  const periodLabel = { all: 'all years', early: `${meta.early[0]}–${meta.early[1]}`, late: `${meta.late[0]}–${meta.late[1]}`, shift: 'change' };

  return (
    <div>
      <div className="card-head">
        <div>
          <h2>The year, species by species</h2>
          <p className="desc">Each row holds four thin strips: egg, caterpillar, chrysalis, adult. Darker weeks have more records
            relative to that stage’s busiest week. “change” compares the two halves of the record. The thin line under the adult strip
            is the flight season given in field guides.</p>
        </div>
        <div className="controls">
          <span className="seg" role="group" aria-label="Period">
            {Object.keys(periodLabel).map((k) => (
              <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{periodLabel[k]}</button>
            ))}
          </span>
          <label>Order by{' '}
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="lat">latitude, south first</option>
              <option value="onset">first adults, earliest first</option>
              <option value="sens">response to temperature</option>
              <option value="trend">trend</option>
              <option value="count">most recorded</option>
              <option value="name">name</option>
            </select>
          </label>
          <label><input type="checkbox" checked={showFlight} onChange={(e) => setShowFlight(e.target.checked)} /> field-guide season</label>
        </div>
      </div>

      <div className="legend" style={{ marginBottom: 6 }}>
        {period === 'shift' ? (
          <span className="gradient-legend">
            <span>Less common in {meta.late.join('–')}</span>
            <span className="bar" style={{ background: `linear-gradient(90deg, ${interp(0)}, ${interp(0.5)}, ${interp(1)})` }} />
            <span>More common in {meta.late.join('–')} (vs {meta.early.join('–')})</span>
          </span>
        ) : STAGE_KEYS.map((k) => (
          <span key={k}><span className="sw" style={{ background: P[k] }} />{STAGE_SHORT[k]}</span>
        ))}
        {showFlight && <span><span className="ln" style={{ borderColor: P.ink, borderTopWidth: 1 }} />flight season in field guides</span>}
        <span className="note">Empty strip: too few records.
          {mode === 'corr' ? '' : ' Raw counts include observer patterns, such as the late-April City Nature Challenge.'}</span>
      </div>

      <div ref={ref}>
        <svg width={width} height={18} style={{ display: 'block' }}>
          {MONTHS.map((mo, i) => (
            <text key={mo} x={LABEL_W + ((MONTH_START_DOY[i] - 1) / 7) * cellW + 3} y={13} className="axis">{mo}</text>
          ))}
          <text x={6} y={13} className="axis">{rows.length} species</text>
        </svg>
        <div className="calendar-scroll" ref={scrollRef} onScroll={(e) => { setScrollTop(e.currentTarget.scrollTop); setTip(null); }}>
          {rows.length ? (
            <div style={{ height }}>
              <canvas ref={canvasRef} className="calendar-canvas" onPointerMove={onMove} onPointerLeave={() => { onHover(null); setTip(null); }}
                onClick={(e) => { const h = hit(e); if (h) onSelect(h.row.s.id); }}
                role="img" aria-label="Life-cycle calendar heat strips for each species" />
            </div>
          ) : <div className="empty">No species match the filters.</div>}
        </div>
      </div>
    </div>
  );
}
