import { useEffect, useMemo, useState, useCallback } from 'react';
import { PALETTES, STAGE_KEYS, STAGE_SHORT } from './lib.js';
import Tooltip, { TooltipContext } from './Tooltip.jsx';
import StoryPanel from './views/StoryPanel.jsx';
import TraitScatter from './views/TraitScatter.jsx';
import SpeciesCard from './views/SpeciesCard.jsx';
import LifeCycleCalendar from './views/LifeCycleCalendar.jsx';
import LatitudeView from './views/LatitudeView.jsx';
import YearsView from './views/YearsView.jsx';
import About from './views/About.jsx';
import SectionNav from './SectionNav.jsx';

const detailCache = new Map();

export default function App() {
  const [data, setData] = useState(null);
  const [effort, setEffort] = useState(null);
  const [error, setError] = useState(null);
  const [theme, setTheme] = useState(() =>
    window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const [tip, setTip] = useState(null);

  // linked state
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [brushIds, setBrushIds] = useState(null);
  const [stage, setStage] = useState('adult');
  const [colorBy, setColorBy] = useState('sensOnset');
  const [mode, setMode] = useState('corr');
  const [filters, setFilters] = useState({ q: '', family: '', volt: '', diapause: '' });
  const [detail, setDetail] = useState(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    Promise.all([fetch('data/summary.json').then((r) => r.json()), fetch('data/effort.json').then((r) => r.json())])
      .then(([s, e]) => {
        setData(s);
        setEffort(e);
        const hasEffort = Object.values(e).some((b) => Object.keys(b.all || {}).length);
        if (!hasEffort) setMode('raw');
        const pick = s.species.find((x) => x.name === 'Papilio glaucus') || s.species[0];
        setSelectedId(pick?.id ?? null);
      })
      .catch((err) => setError(String(err)));
  }, []);

  useEffect(() => {
    if (selectedId == null) return;
    if (detailCache.has(selectedId)) { setDetail(detailCache.get(selectedId)); return; }
    let live = true;
    fetch(`data/species/${selectedId}.json`).then((r) => r.json()).then((d) => {
      detailCache.set(selectedId, d);
      if (live) setDetail(d);
    });
    return () => { live = false; };
  }, [selectedId]);

  const P = PALETTES[theme];
  const species = data?.species ?? [];
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const families = useMemo(() => [...new Set(species.map((s) => s.family).filter(Boolean))].sort(), [species]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return species.filter((s) => {
      if (q && !(`${s.common ?? ''} ${s.name}`.toLowerCase().includes(q))) return false;
      if (filters.family && s.family !== filters.family) return false;
      if (filters.volt && (s.traits?.voltinism ?? 'unknown') !== filters.volt) return false;
      if (filters.diapause && !(s.traits?.diapause ?? []).includes(filters.diapause)) return false;
      return true;
    });
  }, [species, filters]);
  const visible = useMemo(() => (brushIds ? filtered.filter((s) => brushIds.has(s.id)) : filtered), [filtered, brushIds]);
  const filteredIds = useMemo(() => new Set(filtered.map((s) => s.id)), [filtered]);

  const select = useCallback((id) => setSelectedId(id), []);
  const selected = byId.get(selectedId);

  if (error) return <div className="app"><p>Could not load data: {error}. Run the pipeline first (see README).</p></div>;
  if (!data) return <div className="app"><p className="empty">Loading Chrysalis…</p></div>;

  const meta = data.meta;
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const effortAvailable = effort && Object.values(effort).some((b) => Object.keys(b.all || {}).length);

  return (
    <TooltipContext.Provider value={setTip}>
      <div className="app">
        <header className="top" id="top">
          <h1>Chrysalis</h1>
          <p className="subtitle">
            When eggs, caterpillars, chrysalises and adults of {species.length} butterfly species appear in the US and Canada,
            from iNaturalist records {meta.years[0]} to {meta.years[1]}, and how those dates move with spring temperature.
          </p>
          <div className="byline">Vikrant Thakral · CS-GY 6313 Information Visualization, Fall 2026 · <a href="#about">Notes and sources</a></div>
        </header>

        <StoryPanel data={data} species={species} mode={mode} stage={stage} P={P} />

        <div className="filters" role="toolbar" aria-label="Filters">
          <label>
            <input type="search" list="species-list" placeholder="Find a species" aria-label="Find a species" value={filters.q}
              onChange={(e) => {
                setFilters((f) => ({ ...f, q: e.target.value }));
                const hit = species.find((s) => s.common === e.target.value || s.name === e.target.value);
                if (hit) setSelectedId(hit.id);
              }} />
            <datalist id="species-list">
              {species.map((s) => <option key={s.id} value={s.common || s.name}>{s.name}</option>)}
            </datalist>
          </label>
          <label>Family
            <select value={filters.family} onChange={setF('family')}>
              <option value="">All</option>
              {families.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <label>Generations
            <select value={filters.volt} onChange={setF('volt')}>
              <option value="">All</option>
              <option value="U">1 / year</option>
              <option value="B">2 / year</option>
              <option value="M">3+ / year</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
          <label>Overwinters as
            <select value={filters.diapause} onChange={setF('diapause')}>
              <option value="">Any stage</option>
              {STAGE_KEYS.map((k) => <option key={k} value={k}>{STAGE_SHORT[k]}</option>)}
            </select>
          </label>
          <label>Stage
            <span className="seg">
              {STAGE_KEYS.map((k) => (
                <button key={k} aria-pressed={stage === k} onClick={() => setStage(k)}>{STAGE_SHORT[k]}</button>
              ))}
            </span>
          </label>
          <label title="Divide each species' weekly counts by the weekly counts of all butterflies, removing seasonal and year-to-year swings in observer activity.">
            Counts
            <span className="seg">
              <button aria-pressed={mode === 'corr'} disabled={!effortAvailable} onClick={() => setMode('corr')}>effort-corrected</button>
              <button aria-pressed={mode === 'raw'} onClick={() => setMode('raw')}>raw</button>
            </span>
          </label>
          {(brushIds || filters.q || filters.family || filters.volt || filters.diapause) && (
            <button className="linkbtn" onClick={() => { setBrushIds(null); setFilters({ q: '', family: '', volt: '', diapause: '' }); }}>
              clear
            </button>
          )}
          <span className="count">{visible.length} of {species.length} species</span>
        </div>

        <div className="grid">
          <section className="card span-8" id="traits">
            <TraitScatter species={species} filteredIds={filteredIds} brushIds={brushIds} setBrushIds={setBrushIds}
              selectedId={selectedId} hoverId={hoverId} onSelect={select} onHover={setHoverId}
              colorBy={colorBy} setColorBy={setColorBy} mode={mode} stage={stage} P={P} />
          </section>

          <section className="card span-4 species-card" id="species">
            <SpeciesCard sp={selected} mode={mode} stage={stage} P={P} meta={meta} />
          </section>

          <section className="card span-12" id="calendar">
            <LifeCycleCalendar species={visible} selectedId={selectedId} hoverId={hoverId} onSelect={select}
              onHover={setHoverId} mode={mode} stage={stage} meta={meta} P={P} theme={theme} />
          </section>

          <section className="card span-6" id="latitude">
            <LatitudeView sp={selected} detail={detail?.id === selectedId ? detail : null} climate={data.climate}
              meta={meta} mode={mode} effort={effort} P={P} theme={theme} />
          </section>

          <section className="card span-6" id="years">
            <YearsView sp={selected} detail={detail?.id === selectedId ? detail : null} climate={data.climate}
              meta={meta} mode={mode} stage={stage} effort={effort} P={P} />
          </section>
        </div>

        <About meta={meta} species={species} />
        <footer className="foot">
          <span>Data: iNaturalist, LepTraits 1.0, ERA5 (Open-Meteo). Built {meta.generated}.</span>
          <button className="linkbtn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'light page' : 'dark page'}</button>
        </footer>
      </div>
      <SectionNav />
      <Tooltip tip={tip} />
    </TooltipContext.Provider>
  );
}
