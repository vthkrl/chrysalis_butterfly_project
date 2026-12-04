import * as d3 from 'd3';
import { useEffect, useState } from 'react';

export const STAGE_KEYS = ['egg', 'larva', 'pupa', 'adult'];
export const STAGE_LABEL = { egg: 'Egg', larva: 'Larva (caterpillar)', pupa: 'Pupa (chrysalis)', adult: 'Adult' };
export const STAGE_SHORT = { egg: 'Egg', larva: 'Larva', pupa: 'Pupa', adult: 'Adult' };
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_START_DOY = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];

/* Colour-vision-deficiency checked (validate_palette.js, all pairs):
   stages light: all checks pass; stages dark: egg/larva deutan dE 6.5, allowed because strips are labelled and positional.
   Diverging poles: vermillion vs blue (Okabe-Ito), protan dE ~22. */
export const PALETTES = {
  light: {
    surface: '#f7f5ef', surface2: '#eeebe2', ink: '#1d1b17', ink2: '#4d4a43', muted: '#85817a', grid: '#e2ded3', axis: '#c6c1b4',
    egg: '#a07230', larva: '#71a95c', pupa: '#30b9f1', adult: '#8770bf',
    cool: '#0072b2', mid: '#e9e5da', warm: '#d55e00', empty: '#eeebe2', nodata: '#c6c1b4',
  },
  dark: {
    surface: '#1c1b18', surface2: '#26241f', ink: '#ece8de', ink2: '#c2bdb0', muted: '#8c877c', grid: '#2e2c27', axis: '#3d3a33',
    egg: '#cf7a33', larva: '#52a15f', pupa: '#2c9adc', adult: '#8f6ef6',
    cool: '#3b8fd4', mid: '#3d3a33', warm: '#e8681a', empty: '#26241f', nodata: '#57534a',
  },
};

/** Three-stop diverging interpolator (cool -> neutral grey -> warm); callers map meaning onto it. */
export function divergingInterpolator(P) {
  return d3.piecewise(d3.interpolateLab, [P.cool, P.mid, P.warm]);
}

/** Phenology metrics: negative = earlier. Earlier is drawn warm (red), later cool (blue). */
export function shiftColorScale(P, maxAbs) {
  const interp = divergingInterpolator(P);
  return (v) => (v == null || Number.isNaN(v) ? P.nodata : interp(0.5 - Math.max(-1, Math.min(1, v / maxAbs)) / 2));
}

/** Temperature anomaly: warm = red, cool = blue. */
export function tempColorScale(P, maxAbs = 2) {
  const interp = divergingInterpolator(P);
  return (v) => (v == null ? P.nodata : interp(0.5 + Math.max(-1, Math.min(1, v / maxAbs)) / 2));
}

/** Blend stage color with the surface by intensity t (0..1): a one-hue sequential ramp. */
export function stageShade(P, stage, t) {
  if (t <= 0) return P.empty;
  return d3.interpolateLab(P.empty, P[stage])(0.12 + 0.88 * Math.min(1, t));
}

export const METRICS = {
  sensOnset: { label: 'Temperature sensitivity of onset', unit: 'days / °C', short: 'days per +1 °C spring', maxAbs: 10,
    help: 'How many days earlier (−) or later (+) the first 10% of observations arrive per +1 °C of spring (Mar–May) warmth.' },
  sensPeak: { label: 'Temperature sensitivity of peak', unit: 'days / °C', short: 'days per +1 °C spring', maxAbs: 10,
    help: 'Shift of the median observation date per +1 °C of spring warmth.' },
  trendOnset: { label: 'Trend in onset, 2012–2025', unit: 'days / decade', short: 'days per decade', maxAbs: 20,
    help: 'Linear change in onset date across years.' },
  trendPeak: { label: 'Trend in peak, 2012–2025', unit: 'days / decade', short: 'days per decade', maxAbs: 20,
    help: 'Linear change in the median observation date across years.' },
};

export function metric(sp, mode, stage, key) {
  return sp?.metrics?.[mode]?.[stage]?.[key] ?? null;
}

export function doyLabel(doy) {
  const d = new Date(Date.UTC(2021, 0, 1) + (Math.round(doy) - 1) * 864e5);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function weekLabel(w) {
  return `${doyLabel(w * 7 + 1)} – ${doyLabel(w * 7 + 7)}`;
}

export function fmtSigned(v, digits = 1) {
  if (v == null) return '—';
  const s = v.toFixed(digits);
  return v > 0 ? `+${s}` : s.replace('-', '−');
}
export const fmtInt = d3.format(',');

/** Quantile day-of-year from 52 weekly weights (mirrors build_data.py). */
export function weeklyQuantile(w, q) {
  const tot = d3.sum(w);
  if (!tot) return null;
  let cum = 0;
  for (let i = 0; i < w.length; i++) {
    const prev = cum;
    cum += w[i] / tot;
    if (cum >= q) {
      const frac = cum > prev ? (q - prev) / (cum - prev) : 0.5;
      return (i + frac) * 7 + 1;
    }
  }
  return 52 * 7;
}

export function ols(points) {
  if (points.length < 3) return null;
  const mx = d3.mean(points, (p) => p.x);
  const my = d3.mean(points, (p) => p.y);
  let sxy = 0, sxx = 0;
  for (const p of points) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; }
  if (!sxx) return null;
  const b = sxy / sxx;
  const resid = d3.sum(points, (p) => (p.y - my - b * (p.x - mx)) ** 2);
  const se = Math.sqrt(resid / Math.max(1, points.length - 2) / sxx);
  return { slope: b, intercept: my - b * mx, se, mx, my, n: points.length };
}

export function hashUnit(id) {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

/** Measure an element's width. Returns a callback ref, so it keeps working when the element unmounts and remounts. */
export function useSize() {
  const [node, setNode] = useState(null);
  const [size, setSize] = useState({ width: 600, height: 400 });
  useEffect(() => {
    if (!node) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize((s) => (Math.abs(s.width - width) > 1 || Math.abs(s.height - height) > 1 ? { width, height } : s));
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, size];
}

/** Sum a {year: [52]} map over selected years. */
export function sumYears(map, years) {
  const out = new Array(52).fill(0);
  if (!map) return out;
  for (const y of years) {
    const a = map[y];
    if (a) for (let i = 0; i < 52; i++) out[i] += a[i];
  }
  return out;
}

export function range(a, b) { return d3.range(a, b + 1); }

export const VOLT_LABEL = { U: 'Univoltine (1 generation / year)', B: 'Bivoltine (2 / year)', M: 'Multivoltine (3+ / year)' };
