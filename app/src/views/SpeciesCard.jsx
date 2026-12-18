import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as d3 from 'd3';
import { STAGE_KEYS, STAGE_SHORT, MONTHS, MONTH_START_DOY, metric, fmtSigned, fmtInt, VOLT_LABEL, stageShade, shiftColorScale } from '../lib.js';
import { useTooltip } from '../Tooltip.jsx';

function monthlyFromWeekly(w) {
  if (!w) return null;
  const out = new Array(12).fill(0);
  w.forEach((v, i) => {
    const doy = i * 7 + 4;
    let mo = 11;
    for (let k = 0; k < 12; k++) if (doy >= MONTH_START_DOY[k]) mo = k;
    out[mo] += v;
  });
  const mx = d3.max(out) || 1;
  return out.map((v) => v / mx);
}

const strip = (s) => (s ? s.replace(/\s*\(.*\)/, '') : null);
const largePhoto = (url) => url?.replace(/\/(medium|small|square)\.(jpe?g|png)/i, '/large.$2');

function Lightbox({ sp, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Photo of ${sp.common || sp.name}`} onClick={onClose}>
      <figure>
        <img src={largePhoto(sp.photo)} alt={sp.common || sp.name} />
        <figcaption><b>{sp.common || sp.name}</b> · <i>{sp.name}</i>. {sp.photoAttr}, via iNaturalist.</figcaption>
      </figure>
    </div>,
    document.body,
  );
}

export default function SpeciesCard({ sp, mode, stage, P, meta }) {
  const setTip = useTooltip();
  const [zoom, setZoom] = useState(false);
  useEffect(() => setZoom(false), [sp?.id]);
  if (!sp) return <div className="empty">Click a species in any view to see its details.</div>;

  const t = sp.traits;
  const sens = metric(sp, mode, stage, 'sensOnset');
  const trend = metric(sp, mode, stage, 'trendOnset');
  const color = shiftColorScale(P, 10);
  const nAll = sp.n.all;
  const total = d3.sum(STAGE_KEYS, (k) => nAll[k] ?? 0) || 1;
  const obsMonths = monthlyFromWeekly(sp.cal[mode]?.all?.adult ?? sp.cal.raw?.all?.adult);
  const stageName = STAGE_SHORT[stage].toLowerCase();

  return (
    <div className="swap" key={sp.id}>
      {sp.photo && (
        <button className="photo-btn" onClick={() => setZoom(true)} aria-label="Enlarge photo">
          <img className="photo" src={sp.photo} alt={`${sp.common || sp.name} (iNaturalist photo)`} loading="lazy" />
        </button>
      )}
      {sp.photoAttr && <div className="attr">{sp.photoAttr}, via iNaturalist</div>}
      {zoom && <Lightbox sp={sp} onClose={() => setZoom(false)} />}

      <h3>{sp.common || sp.name}</h3>
      <div className="sci">{sp.name}{sp.family ? <span style={{ fontStyle: 'normal' }}> · {sp.family}{sp.subfamily ? ` (${sp.subfamily})` : ''}</span> : null}</div>

      <dl className="kv">
        <div>
          <dt>Climate response</dt>
          <dd>
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: color(sens?.slope ?? null), marginRight: 6 }} />
            <span className="num">{sens ? `${fmtSigned(sens.slope)} ± ${sens.se}` : '—'}</span> days of {stageName} onset per +1 °C spring
          </dd>
        </div>
        <div><dt>Trend</dt><dd><span className="num">{trend ? `${fmtSigned(trend.slope)} ± ${trend.se}` : '—'}</span> days per decade</dd></div>
        <div><dt>Generations</dt><dd>{t?.voltinism ? VOLT_LABEL[t.voltinism] : 'Unknown'}</dd></div>
        <div><dt>Overwinters as</dt><dd>{t?.diapause?.length ? t.diapause.map((d) => STAGE_SHORT[d].toLowerCase()).join(', ') : 'Unknown'}</dd></div>
        <div><dt>Wingspan</dt><dd className="num">{t?.wingspan ? `${t.wingspan.filter(Boolean).map((v) => v.toFixed(1)).join('–')} cm` : '—'}</dd></div>
        <div><dt>Latitude</dt><dd className="num">{sp.lat ? `${sp.lat.p10.toFixed(0)}–${sp.lat.p90.toFixed(0)}°N (median ${sp.lat.median.toFixed(1)}°)` : '—'}</dd></div>
        <div><dt>Habitat</dt><dd>{[strip(t?.canopy), strip(t?.moisture), strip(t?.edge)].filter(Boolean).join(' · ') || '—'}</dd></div>
        <div><dt>Host plants</dt><dd>{t?.hostFamily ? `${t.hostFamily}${t.nHostFamilies > 1 ? ` + ${t.nHostFamilies - 1} other famil${t.nHostFamilies > 2 ? 'ies' : 'y'}` : ''}` : '—'}</dd></div>
      </dl>

      <div className="sublabel">Records by life stage</div>
      <svg width="100%" height={8} viewBox="0 0 300 8" preserveAspectRatio="none" style={{ display: 'block' }} className="hov-group">
        {(() => {
          let x0 = 0;
          return STAGE_KEYS.map((k) => {
            const w = (300 * (nAll[k] ?? 0)) / total;
            const r = <rect key={k} x={x0} width={Math.max(0, w - 1.5)} height={8} fill={P[k]}
              onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, content: (
                <><div className="tv">{fmtInt(nAll[k] ?? 0)}</div><div className="tl">{STAGE_SHORT[k]} records ({(100 * (nAll[k] ?? 0) / total).toFixed(1)}%)</div></>) })}
              onPointerLeave={() => setTip(null)} />;
            x0 += w;
            return w > 0 ? r : null;
          });
        })()}
      </svg>
      <div className="legend" style={{ marginTop: 6 }}>
        {STAGE_KEYS.map((k) => <span key={k}><span className="sw" style={{ background: P[k] }} />{STAGE_SHORT[k]} <span style={{ fontFamily: 'var(--mono)' }}>{fmtInt(nAll[k] ?? 0)}</span></span>)}
      </div>

      <div className="sublabel">Adult season: field guides vs observed</div>
      <svg width="100%" height={46} viewBox="0 0 300 46" style={{ display: 'block' }}>
        {MONTHS.map((mo, i) => {
          const x = 70 + i * 19;
          const fg = t?.flightMonths?.[i];
          return (
            <g key={mo}>
              <rect x={x} y={2} width={17} height={12} fill={fg === 1 ? P.ink2 : 'none'} stroke={P.axis} strokeWidth={0.75} />
              <rect x={x} y={17} width={17} height={12} fill={obsMonths ? stageShade(P, 'adult', obsMonths[i]) : 'none'} stroke={P.axis} strokeWidth={0.75} />
              <text x={x + 8.5} y={41} textAnchor="middle" style={{ fontSize: 9 }}>{mo[0]}</text>
            </g>
          );
        })}
        <text x={0} y={12} style={{ fontSize: 10 }}>Field guides</text>
        <text x={0} y={27} style={{ fontSize: 10 }}>iNaturalist</text>
      </svg>

      {(sp.traitMatch === 'epithet' || sp.traitMatch === 'synonym') && <div className="note">Traits matched to LepTraits name <i>{t.lepName}</i> (taxonomic synonym).</div>}
      {!t && <div className="note">This species is not in LepTraits; trait fields are unavailable.</div>}
      {sp.wiki && (
        <details className="wiki-more">
          <summary>About this species</summary>
          <p className="wiki">{sp.wiki}</p>
        </details>
      )}
      <div style={{ display: 'flex', gap: 16 }}>
        <a href={`https://www.inaturalist.org/taxa/${sp.id}`} target="_blank" rel="noreferrer">iNaturalist</a>
        {sp.wikiUrl && <a href={sp.wikiUrl} target="_blank" rel="noreferrer">Wikipedia</a>}
      </div>
    </div>
  );
}
