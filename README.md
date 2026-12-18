# Chrysalis

**Is a warmer spring moving the butterfly calendar?** An interactive visualization of the egg, caterpillar, chrysalis and adult
seasons of 726 North American butterflies. It uses iNaturalist life-stage observations (2012–2025), compares them across years,
latitudes and ERA5 spring temperatures, and adds LepTraits species traits.

CS-GY 6313 Information Visualization, Fall 2026 · Vikrant Thakral

**Live demo:** https://vthkrl.github.io/chrysalis_butterfly_project/ (no install needed; the built data is in the repo)

## Views (all linked)

| # | View | What it answers |
|---|------|-----------------|
| – | **Climate signal at a glance** | Headline: median shift in onset per +1 °C of spring warmth; distribution across species; spring temperature anomalies per latitude band, 1991–2025 |
| 1 | **Trait overview** (scatter) | Where each species lives × generations per year, coloured by its temperature sensitivity or trend. Brush to filter everything; table view |
| 2 | **Life-cycle calendar** | One row per species, four strips (egg / larva / pupa / adult) × 52 weeks. Periods: all years, 2012–2018, 2019–2025, **Change** (recent − early). Field-guide flight months overlaid |
| 3 | **Latitude comparison** | Selected species’ calendar per latitude band, north at the top, each band with a small locator map; early vs recent median markers, week each band normally reaches 10 °C |
| 4 | **Years & climate** | Selected species’ calendar for each year 2012–2025 next to that spring’s temperature anomaly, plus onset/median date vs spring temperature with regression (days per °C) |
| – | **Species detail card** | Photo, names, traits, records per life stage, field-guide vs observed flight season, sensitivity and trend |

Global controls: life stage analysed, observer-effort correction (on by default), family, generations, overwintering stage, search.

## Dependencies

| Part | Needs | Install |
|---|---|---|
| Data pipeline | Python 3.10+, pandas, numpy, requests | `pip install -r requirements.txt` |
| App | Node 18+ (React 19, D3 7, Vite; exact versions in `app/package-lock.json`) | `cd app && npm install` |

No API keys are needed: iNaturalist and Open-Meteo (ERA5) are public APIs, and LepTraits is a public CSV.

## Quick start (uses the data already in the repo)

The built JSON in `app/public/data/` is committed, so the app runs without re-fetching anything:

```bash
cd app
npm install
npm run dev               # open http://localhost:5173
```

## Run the full pipeline

```bash
# 1. data
pip install -r requirements.txt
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

## Example usage

1. **Read the headline.** The top panel states the median shift in adult onset per +1 °C of spring warmth, with 95% intervals,
   and how many species moved clearly earlier or later. Switch **Stage** to Larva or Pupa to ask the same of other life stages,
   and **Counts** to raw to see what the observer-effort correction changes.
2. **Find a group.** In *Where they live, and how many broods*, drag a box around the northern single-brood species.
   Every other chart narrows to them; click empty space to clear.
3. **Pick a species.** Type “Mourning Cloak” in *Find a species* (or click any dot or calendar row). The species card shows its
   photo, traits, and its sensitivity with ± uncertainty.
4. **Compare periods.** In *The year, species by species*, set Period to **Change** to see which weeks gained or lost records
   between 2012–2018 and 2019–2025.
5. **Compare places and years.** *North to south* shows the selected species band by band; *Year by year* lines its calendar up
   against each spring’s temperature and fits days of shift per °C. Toggle Onset/Median there.

## Layout

```
pipeline/   config.py, fetch_inat.py, fetch_climate.py, build_data.py
data/raw/   leptraits_consensus.csv, inat.json, climate.json   (inputs)
data/cache/ per-request iNaturalist cache (not in the repo)
app/        React + D3 (Vite). public/data/ holds the built JSON
```

Methods, limitations and references are in the app's “Notes and sources” section.
