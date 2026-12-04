/**
 * Render a scale-accurate PNG of temperate North America for the latitude view.
 *
 * Projection: equidistant cylindrical (plate carrée) with standard parallel PHI0.
 *   x = (lon - WEST) * cos(PHI0),  y = NORTH - lat
 * so latitude is linear on the y-axis and degrees of latitude and longitude have
 * true relative length at PHI0. The app places the image with a linear latitude
 * scale, so latitude-band boundaries line up exactly with the map.
 *
 * Input : data/raw/naturalearth/*.geojson (Natural Earth 1:50m, public domain)
 * Output: public/map/north_america_{light,dark}.png and north_america.json (bounds)
 *
 * Run: node scripts/make_map.mjs   (from app/)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoProjection, geoPath } from 'd3-geo';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const NE = path.resolve(here, '../../data/raw/naturalearth');
const OUT = path.resolve(here, '../public/map');

export const BOUNDS = { west: -128, east: -64, south: 24.5, north: 58 };
const PHI0 = 41.25;                       // mid-latitude of the window
const WIDTH = 1600;                       // px (2x for sharp rendering)
const k = Math.cos((PHI0 * Math.PI) / 180);
const spanX = (BOUNDS.east - BOUNDS.west) * k;
const spanY = BOUNDS.north - BOUNDS.south;
const HEIGHT = Math.round((WIDTH * spanY) / spanX);
const pxPerDeg = WIDTH / spanX;

// raw projection in radians -> [x, y]; d3 flips y, so return +phi
const raw = (lambda, phi) => [lambda * k, phi];
const deg = Math.PI / 180;
const projection = geoProjection(raw)
  .scale(pxPerDeg / deg)
  .translate([0, 0])
  .clipExtent([[0, 0], [WIDTH, HEIGHT]]);
// shift so (WEST, NORTH) is the top-left corner
const [x0, y0] = projection([BOUNDS.west, BOUNDS.north]);
projection.translate([-x0, -y0]);
const pathGen = geoPath(projection);

const load = (f) => JSON.parse(fs.readFileSync(path.join(NE, f), 'utf8'));
const countries = load('ne_50m_admin_0_countries.geojson');
const lines = load('ne_50m_admin_1_states_provinces_lines.geojson');
const lakes = load('ne_50m_lakes.geojson');

const keepCountry = (f) => ['North America'].includes(f.properties.CONTINENT);
const keepLine = (f) => ['USA', 'CAN', 'MEX', 'United States of America', 'Canada', 'Mexico']
  .includes(f.properties.ADM0_A3 || f.properties.adm0_a3 || f.properties.ADM0_NAME || f.properties.adm0_name);
const keepLake = (f) => (f.properties.scalerank ?? 0) <= 4;

const STYLES = {
  light: { land: '#e8e3d5', coast: '#a9a291', admin: '#c9c2b2', lake: '#f7f5ef' },
  dark: { land: '#2b2924', coast: '#5a5548', admin: '#3d3a33', lake: '#1c1b18' },
};

function svg(theme) {
  const s = STYLES[theme];
  const d = (fc, filter) => fc.features.filter(filter).map((f) => pathGen(f)).filter(Boolean).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <path d="${d(countries, keepCountry)}" fill="${s.land}" stroke="${s.coast}" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="${d(lakes, keepLake)}" fill="${s.lake}" stroke="${s.coast}" stroke-width="1.2"/>
  <path d="${d(lines, keepLine)}" fill="none" stroke="${s.admin}" stroke-width="1.1"/>
</svg>`;
}

fs.mkdirSync(OUT, { recursive: true });
for (const theme of ['light', 'dark']) {
  await sharp(Buffer.from(svg(theme))).png({ compressionLevel: 9 }).toFile(path.join(OUT, `north_america_${theme}.png`));
}
const meta = { ...BOUNDS, projection: 'equidistant cylindrical', standardParallel: PHI0, width: WIDTH, height: HEIGHT,
  source: 'Natural Earth 1:50m (public domain)' };
fs.writeFileSync(path.join(OUT, 'north_america.json'), JSON.stringify(meta, null, 2));
console.log('wrote', OUT, meta);
