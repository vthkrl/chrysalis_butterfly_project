import { useEffect, useRef, useState } from 'react';

const SECTIONS = [
  { id: 'top', label: 'Title' },
  { id: 'overview', label: 'Overview' },
  { id: 'traits', label: 'Where they live' },
  { id: 'species', label: 'Species details' },
  { id: 'calendar', label: 'The year, species by species' },
  { id: 'latitude', label: 'North to south' },
  { id: 'years', label: 'Year by year' },
  { id: 'about', label: 'Notes and sources' },
];

/** Small floating table of contents, bottom right. Collapsed by default. */
export default function SectionNav() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('top');
  const lockUntil = useRef(0);   // after a click, keep the clicked item highlighted while the page scrolls

  // track which section is on screen
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (vis[0] && Date.now() > lockUntil.current) setActive(vis[0].target.id);
    }, { rootMargin: '-20% 0px -60% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const go = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    lockUntil.current = Date.now() + 1200;
    setActive(id);
  };

  return (
    <nav className={`section-nav${open ? ' open' : ''}`} aria-label="Sections">
      {open && (
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button className={active === s.id ? 'active' : ''} aria-current={active === s.id ? 'true' : undefined}
                onClick={() => go(s.id)}>{s.label}</button>
            </li>
          ))}
        </ol>
      )}
      <button className="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close' : 'Sections'}
      </button>
    </nav>
  );
}
