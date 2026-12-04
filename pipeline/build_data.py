"""Build the JSON files the Chrysalis web app loads.

Inputs : data/raw/inat.json, data/raw/climate.json, data/raw/leptraits_consensus.csv
Outputs: app/public/data/summary.json        all species, traits, calendars, metrics, climate
         app/public/data/species/<id>.json  per-year x band x stage calendars + per-year metrics
         app/public/data/effort.json        all-butterfly baseline (observer effort)

Method notes
- Weekly iNat histogram bins (week start dates) are mapped to week-of-year 0..51 using
  the mid-week date. Week 52 (the last 1-2 days of the year) folds into week 51.
- Phenology metrics per (species, stage, band, year): the 10th / 50th / 90th percentile
  day-of-year of observations ("onset", "peak/median", "end"), from the cumulative
  weekly distribution with linear interpolation. Requires n >= MIN_N observations.
- Effort correction: weekly species counts divided by weekly counts of ALL butterflies
  (same stage, band and year), which removes seasonal swings in observer activity.
- Climate: ERA5 daily mean temperature averaged across sample points in each band.
  Spring = Mar-May mean; anomaly vs the 1991-2020 baseline.
- Sensitivity (days per degC) and trend (days per decade): ordinary least squares on
  band-centred values (band fixed effects), pooled across latitude bands, so a change
  in where people observe does not masquerade as a change in timing.
"""
import datetime as dt
import json
import math
import re
from collections import defaultdict

import numpy as np
import pandas as pd

from config import (BANDS, CLIMATE_BASELINE, EARLY, LATE, OUT, PAPILIONOIDEA, RAW, SPRING_MONTHS,
                    STAGES, YEAR_END, YEAR_START)

MIN_N = 15            # min observations for a per-year metric
MIN_N_PERIOD = 10     # min observations to draw a period calendar
MIN_YEARS = 6         # min band-years for a regression
YEARS = list(range(YEAR_START, YEAR_END + 1))
SK = [s["key"] for s in STAGES]
BK = [b["key"] for b in BANDS]


def week_index(datestr):
    d = dt.date.fromisoformat(datestr) + dt.timedelta(days=3)
    return d.year, min(51, (d.timetuple().tm_yday - 1) // 7)


def quantiles(counts, qs=(0.1, 0.5, 0.9)):
    c = np.asarray(counts, float)
    tot = c.sum()
    if tot <= 0:
        return None
    cum = np.cumsum(c) / tot
    out = []
    for q in qs:
        i = int(np.searchsorted(cum, q))
        prev = cum[i - 1] if i > 0 else 0.0
        frac = (q - prev) / (cum[i] - prev) if cum[i] > prev else 0.5
        out.append(round(float((i + frac) * 7 + 1), 1))   # day of year
    return out


def ols(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    n = len(x)
    if n < MIN_YEARS or np.var(x) == 0:
        return None
    b = float(np.sum(x * y) / np.sum(x * x))   # inputs already centred
    resid = y - b * x
    dof = max(1, n - 2)
    se = float(math.sqrt(np.sum(resid ** 2) / dof / np.sum(x * x)))
    return {"slope": round(b, 2), "se": round(se, 2), "n": n}


def centred_regression(rows, xkey, ykey):
    """rows: list of dicts with band, xkey, ykey. Centre within band then pool."""
    by = defaultdict(list)
    for r in rows:
        by[r["band"]].append(r)
    xs, ys = [], []
    for band_rows in by.values():
        if len(band_rows) < 3:
            continue
        mx = np.mean([r[xkey] for r in band_rows])
        my = np.mean([r[ykey] for r in band_rows])
        xs += [r[xkey] - mx for r in band_rows]
        ys += [r[ykey] - my for r in band_rows]
    return ols(xs, ys)


# ---------------------------------------------------------------- climate
def build_climate():
    raw = json.loads((RAW / "climate.json").read_text(encoding="utf8"))
    out = {}
    for b in BK:
        d = raw[b]
        temps = np.nanmean(np.array(d["temps"], dtype=float), axis=0)
        df = pd.DataFrame({"date": pd.to_datetime(d["dates"]), "t": temps})
        df["year"] = df.date.dt.year
        df["month"] = df.date.dt.month
        df["week"] = np.minimum(51, (df.date.dt.dayofyear - 1) // 7)
        base = df[(df.year >= CLIMATE_BASELINE[0]) & (df.year <= CLIMATE_BASELINE[1])]
        clim = base.groupby("week").t.mean().round(2).tolist()
        spring = df[df.month.isin(SPRING_MONTHS)].groupby("year").t.mean()
        spring_base = spring.loc[CLIMATE_BASELINE[0]:CLIMATE_BASELINE[1]].mean()
        annual = df.groupby("year").t.mean()
        annual_base = annual.loc[CLIMATE_BASELINE[0]:CLIMATE_BASELINE[1]].mean()
        wk = df[df.year.isin(YEARS)].groupby(["year", "week"]).t.mean().round(1)
        out[b] = {
            "weeklyClim": clim,
            "springMean": round(float(spring_base), 2),
            "springAnom": {int(y): round(float(v - spring_base), 2) for y, v in spring.items()},
            "annualAnom": {int(y): round(float(v - annual_base), 2) for y, v in annual.items()},
            "weeklyByYear": {int(y): wk.loc[y].tolist() for y in YEARS if y in wk.index.get_level_values(0)},
        }
    return out


# ---------------------------------------------------------------- LepTraits
def load_traits():
    lt = pd.read_csv(RAW / "leptraits_consensus.csv", low_memory=False)
    lt = lt.drop_duplicates("Species")
    return lt.set_index("Species")


# Recent splits / name changes where iNaturalist and LepTraits disagree on the epithet.
MANUAL_SYNONYMS = {
    "Atalopedes huron": "Atalopedes campestris",      # split from A. campestris (2023)
    "Polites peckius": "Polites coras",               # older name in LepTraits
    "Coenonympha california": "Coenonympha tullia",   # split from C. tullia
}


# Epithet matches that pass the genus check but are different species.
EPITHET_BLOCKLIST = {"Cecropterus nevada"}   # Nevada Cloudywing, not the Nevada Skipper (Hesperia nevada)
# LepTraits genera that share an epithet with a North American species but are unrelated Old World taxa
# (e.g. Boloria myrina vs Cethosia myrina, Colias gigantea vs Aporia gigantea).
NON_NEARCTIC_GENERA = {"Cethosia", "Euptera", "Aphnaeus", "Cepora", "Aporia", "Telipna", "Acraea", "Polyommatus"}


def match_traits(name, family, lt):
    if name in lt.index:
        return lt.loc[name], "exact"
    if MANUAL_SYNONYMS.get(name) in lt.index:
        return lt.loc[MANUAL_SYNONYMS[name]], "synonym"
    if name in EPITHET_BLOCKLIST:
        return None, None
    # Taxonomy differs between iNat and LepTraits for some genera (e.g. Cupido / Everes):
    # fall back to a unique match on the specific epithet within the same family. All such matches
    # were reviewed by hand; genera that produced wrong (Old World) matches are excluded.
    epithet = name.split()[-1]
    cand = lt[(lt.Family == family) & (lt.index.str.split().str[-1] == epithet)
              & ~(lt.index.str.split().str[0].isin(NON_NEARCTIC_GENERA))]
    if len(cand) == 1:
        return cand.iloc[0], "epithet"
    return None, None


def clean(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    if isinstance(v, (np.floating,)):
        return round(float(v), 2)
    if isinstance(v, (np.integer,)):
        return int(v)
    return v


def trait_record(row):
    if row is None:
        return None
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    volt = clean(row.get("Voltinism"))
    dia = clean(row.get("DiapauseStage"))
    dia_names = {"E": "egg", "L": "larva", "P": "pupa", "A": "adult"}
    ws = [clean(row.get("WS_L")), clean(row.get("WS_U"))]
    return {
        "lepName": row.name,
        "voltinism": volt,
        "voltN": {"U": 1, "B": 2, "M": 3}.get(volt),
        "diapause": sorted({dia_names[c] for c in str(dia) if c in dia_names}, key=SK.index) if dia else [],
        "wingspan": ws if any(ws) else None,
        "flightMonths": [clean(row.get(m)) for m in months],
        "flightDuration": clean(row.get("FlightDuration")),
        "canopy": clean(row.get("CanopyAffinity")),
        "edge": clean(row.get("EdgeAffinity")),
        "moisture": clean(row.get("MoistureAffinity")),
        "disturbance": clean(row.get("DisturbanceAffinity")),
        "nHostFamilies": clean(row.get("NumberOfHostplantFamilies")),
        "hostFamily": clean(row.get("SoleHostplantFamily")) or clean(row.get("PrimaryHostplantFamily"))
                      or clean(row.get("EqualHostplantFamily")),
        "oviposition": clean(row.get("OvipositionStyle")),
    }


def strip_html(s, limit=600):
    if not s:
        return None
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > limit:
        s = s[:limit].rsplit(" ", 1)[0] + "…"
    return s


# ---------------------------------------------------------------- main
def main():
    inat = json.loads((RAW / "inat.json").read_text(encoding="utf8"))
    climate = build_climate()
    lt = load_traits()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "species").mkdir(exist_ok=True)

    # weekly matrices: grid[taxon][stage][band] -> {year: np.array(52)}
    def to_grid(hist):
        g = defaultdict(lambda: np.zeros(52))
        for date, v in hist.items():
            y, w = week_index(date)
            if YEAR_START <= y <= YEAR_END:
                g[y][w] += v
        return g

    H = inat["hist"]
    effort = {b: {s: to_grid(H.get(f"{PAPILIONOIDEA}|{s}|{b}", {})) for s in SK + ["all"]} for b in BK}

    species_out = []
    n_matched = {"exact": 0, "epithet": 0, "synonym": 0, None: 0}
    for sp in inat["species"]:
        tid = sp["id"]
        # stages with < 10 records are skipped by the fetcher, so missing keys mean "no records";
        # a species with no adult data at all has not been fetched yet (partial build).
        if not any(f"{tid}|adult|{b}" in H for b in BK):
            continue
        t = inat["taxa"].get(str(tid)) or inat["taxa"].get(tid) or {}
        anc = {a["rank"]: a["name"] for a in t.get("ancestors", [])}
        family = anc.get("family")
        row, how = match_traits(sp["name"], family, lt)
        n_matched[how] += 1

        grid = {s: {b: to_grid(H.get(f"{tid}|{s}|{b}", {})) for b in BK} for s in SK}

        # ---- per-year metrics, raw and effort-corrected
        per_year = {}
        reg_rows = {m: {s: [] for s in SK} for m in ("raw", "corr")}
        adult_band_tot = {b: sum(a.sum() for a in grid["adult"][b].values()) for b in BK}
        tot_adult = sum(adult_band_tot.values()) or 1
        wts = {b: adult_band_tot[b] / tot_adult for b in BK}
        for mode in ("raw", "corr"):
            per_year[mode] = {}
            for s in SK:
                per_year[mode][s] = {}
                for b in BK + ["all"]:
                    rows = {}
                    for y in YEARS:
                        if b == "all":
                            cnt = sum(grid[s][bb][y] for bb in BK)
                            base = sum(effort[bb][s][y] for bb in BK)
                        else:
                            cnt = grid[s][b][y]
                            base = effort[b][s][y]
                        n = int(cnt.sum())
                        if n < MIN_N:
                            continue
                        w = cnt if mode == "raw" else np.divide(cnt, base, out=np.zeros(52), where=base > 0)
                        q = quantiles(w)
                        if q is None:
                            continue
                        if b == "all":
                            temp = sum(wts[bb] * climate[bb]["springAnom"][y] for bb in BK)
                        else:
                            temp = climate[b]["springAnom"][y]
                        rows[y] = {"n": n, "q": q, "t": round(temp, 2)}
                        if b != "all":
                            reg_rows[mode][s].append({"band": b, "year": y, "t": temp,
                                                      "q10": q[0], "q50": q[1]})
                    if rows:
                        per_year[mode][s][b] = rows

        metrics = {}
        for mode in ("raw", "corr"):
            metrics[mode] = {}
            for s in SK:
                rr = reg_rows[mode][s]
                metrics[mode][s] = {
                    "sensOnset": centred_regression(rr, "t", "q10"),
                    "sensPeak": centred_regression(rr, "t", "q50"),
                    "trendOnset": (lambda r: r and {**r, "slope": round(r["slope"] * 10, 1), "se": round(r["se"] * 10, 1)})(
                        centred_regression(rr, "year", "q10")),
                    "trendPeak": (lambda r: r and {**r, "slope": round(r["slope"] * 10, 1), "se": round(r["se"] * 10, 1)})(
                        centred_regression(rr, "year", "q50")),
                }

        # ---- period calendars (all bands pooled), scaled 0-100 per stage
        n_all_holder, n_early_holder, n_late_holder = {}, {}, {}
        def period_cal(y0, y1, corrected):
            """Pooled calendar for a period, scaled 0-100. Corrected: per year, species counts / all-butterfly
            counts (summed over bands), then summed over years."""
            cal, ns = {}, {}
            for s in SK:
                v = np.zeros(52)
                n = 0
                for y in range(y0, y1 + 1):
                    cnt = sum(grid[s][b][y] for b in BK)
                    n += int(cnt.sum())
                    if corrected:
                        base = sum(effort[b][s][y] for b in BK)
                        v += np.divide(cnt, base, out=np.zeros(52), where=base > 0)
                    else:
                        v += cnt
                ns[s] = n
                cal[s] = (np.round(100 * v / v.max()).astype(int).tolist()
                          if n >= MIN_N_PERIOD and v.max() > 0 else None)
            return cal, ns

        cals = {}
        for mode_key, corrected in (("raw", False), ("corr", True)):
            cals[mode_key] = {}
            for pk, (y0, y1) in {"all": (YEAR_START, YEAR_END), "early": EARLY, "late": LATE}.items():
                cals[mode_key][pk], n_tmp = period_cal(y0, y1, corrected)
                if mode_key == "raw":
                    {"all": n_all_holder, "early": n_early_holder, "late": n_late_holder}[pk].update(n_tmp)

        lats = inat["lat"].get(str(tid)) or inat["lat"].get(tid) or []
        lat_stats = None
        if lats:
            a = np.array(lats)
            lat_stats = {"median": round(float(np.median(a)), 2), "p10": round(float(np.percentile(a, 10)), 2),
                         "p90": round(float(np.percentile(a, 90)), 2), "n": len(lats)}

        photo = t.get("default_photo") or {}
        rec = {
            "id": tid,
            "name": sp["name"],
            "common": t.get("preferred_common_name"),
            "family": family,
            "subfamily": anc.get("subfamily"),
            "count": sp["count"],
            "photo": photo.get("medium_url"),
            "photoAttr": photo.get("attribution"),
            "wiki": strip_html(t.get("wikipedia_summary")),
            "wikiUrl": t.get("wikipedia_url"),
            "lat": lat_stats,
            "bandShare": {b: round(wts[b], 3) for b in BK},
            "traits": trait_record(row),
            "traitMatch": how,
            "n": {"all": n_all_holder, "early": n_early_holder, "late": n_late_holder},
            "cal": cals,
            "metrics": metrics,
        }
        species_out.append(rec)

        # ---- per-species detail file
        detail = {"id": tid, "years": {}, "perYear": per_year}
        for s in SK:
            for b in BK:
                ys = {y: grid[s][b][y].astype(int).tolist() for y in YEARS if grid[s][b][y].sum() > 0}
                if ys:
                    detail["years"].setdefault(b, {})[s] = ys
        (OUT / "species" / f"{tid}.json").write_text(json.dumps(detail, separators=(",", ":")), encoding="utf8")

    eff_out = {b: {s: {y: effort[b][s][y].astype(int).tolist() for y in YEARS if effort[b][s][y].sum() > 0}
                   for s in SK + ["all"]} for b in BK}
    (OUT / "effort.json").write_text(json.dumps(eff_out, separators=(",", ":")), encoding="utf8")

    summary = {
        "meta": {
            "generated": dt.date.today().isoformat(),
            "years": [YEAR_START, YEAR_END], "early": list(EARLY), "late": list(LATE),
            "stages": STAGES, "bands": BANDS, "climateBaseline": list(CLIMATE_BASELINE),
            "minN": MIN_N, "minYears": MIN_YEARS,
            "traitMatches": {str(k): v for k, v in n_matched.items()},
        },
        "climate": climate,
        "species": species_out,
    }
    (OUT / "summary.json").write_text(json.dumps(summary, separators=(",", ":")), encoding="utf8")
    print(f"{len(species_out)} species written; trait matches {n_matched}")


if __name__ == "__main__":
    main()
