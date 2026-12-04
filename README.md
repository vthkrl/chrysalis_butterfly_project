# Chrysalis

**Is a warmer spring moving the butterfly calendar?** An interactive visualization of the egg, caterpillar, chrysalis and adult
seasons of 726 North American butterflies. It uses iNaturalist life-stage observations (2012–2025), compares them across years,
latitudes and ERA5 spring temperatures, and adds LepTraits species traits.

CS-GY 6313 Information Visualization, Fall 2026 · Vikrant Thakral

## Views (all linked)

| # | View | What it answers |
|---|------|-----------------|
| – | **Climate signal at a glance** | Headline: median shift in onset per +1 °C of spring warmth; distribution across species; spring temperature anomalies per latitude band, 1991–2025 |
| 1 | **Trait overview** (scatter) | Where each species lives × generations per year, coloured by its temperature sensitivity or trend. Brush to filter everything; table view |
| 2 | **Life-cycle calendar** | One row per species, four strips (egg / larva / pupa / adult) × 52 weeks. Periods: all years, 2012–2018, 2019–2025, **Change** (recent − early). Field-guide flight months overlaid |
| 3 | **Latitude comparison** | Selected species’ calendar per latitude band, drawn over a scale-accurate map of North America (equidistant cylindrical, Natural Earth), early vs recent median markers, week each band normally reaches 10 °C |
| 4 | **Years & climate** | Selected species’ calendar for each year 2012–2025 next to that spring’s temperature anomaly, plus onset/peak date vs spring temperature with regression (days per °C) |
| – | **Species detail card** | Photo, names, traits, records per life stage, field-guide vs observed flight season, sensitivity and trend |

Global controls: life stage analysed, observer-effort correction (on by default), family, generations, overwintering stage, search.

## Run it

```bash
# 1. data (Python 3.10+, needs pandas, numpy, requests)
cd pipeline
python fetch_inat.py      # ~7,400 iNaturalist API requests at ~1.5/s ≈ 3–4 h incl. rate-limit pauses; cached and resumable
python fetch_climate.py   # ERA5 temperatures via Open-Meteo, ~1 min
python build_data.py      # writes app/public/data/*.json
# (LepTraits is downloaded to data/raw/leptraits_consensus.csv:
#  https://raw.githubusercontent.com/RiesLabGU/LepTraits/main/consensus/consensus.csv)

# 2. app (Node 18+)
cd ../app
npm install
node scripts/make_map.mjs # optional: re-render the North America map PNGs (needs data/raw/naturalearth/*.geojson)
npm run dev               # http://localhost:5173
npm run build             # static site in app/dist (deployable to GitHub Pages / Netlify)
```

`CACHE_ONLY=1 python fetch_inat.py` rebuilds `inat.json` from whatever is already cached, without network calls.

## Layout

```
pipeline/   config.py, fetch_inat.py, fetch_climate.py, build_data.py
data/raw/   leptraits_consensus.csv, inat.json, climate.json   (inputs)
data/cache/ per-request iNaturalist cache
app/        React + D3 (Vite). public/data/ holds the built JSON
docs/       feedback response, report / slide material, literature survey draft
```

Methods, limitations and references are in the app's “Notes and sources” section and in `docs/`.
