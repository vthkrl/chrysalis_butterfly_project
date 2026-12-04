"""Fetch iNaturalist data for Chrysalis.

Every response is cached on disk (data/cache/inat/<hash>.json), so the script
is resumable: re-running it only requests what is missing.

Steps
  1. Top-N butterfly species by research-grade observations in the US + Canada.
  2. Taxon details (photos, Wikipedia summary) in batches of 30.
  3. A random sample of 200 observations per species -> latitude distribution.
  4. Weekly observation histograms (2012-2025) per species x life stage x latitude band.
  5. The same histograms for all butterflies (observer-effort baseline).
"""
import hashlib
import json
import os
import sys
import time

import requests

MIN_STAGE_RECORDS = 10

from config import (BANDS, CACHE, INAT, LNG, N_SPECIES, PAPILIONOIDEA, PLACES, QUALITY,
                    RAW, REQUEST_DELAY_S, STAGES, USER_AGENT, YEAR_END, YEAR_START)

CDIR = CACHE / "inat"
CDIR.mkdir(parents=True, exist_ok=True)
session = requests.Session()
session.headers["User-Agent"] = USER_AGENT
_last = [0.0]
stats = {"net": 0, "cached": 0}


def get(path, params):
    key = hashlib.sha1((path + json.dumps(params, sort_keys=True)).encode()).hexdigest()
    f = CDIR / f"{key}.json"
    if f.exists():
        stats["cached"] += 1
        return json.loads(f.read_text(encoding="utf8"))
    if os.environ.get("CACHE_ONLY"):          # build from whatever is cached so far
        return None
    attempt = 0
    while True:
        attempt += 1
        wait = REQUEST_DELAY_S - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            r = session.get(INAT + path, params=params, timeout=60)
        except requests.RequestException as e:
            print("  network error", e, file=sys.stderr)
            time.sleep(min(600, 10 * attempt))
            continue
        if r.status_code == 200:
            data = r.json()
            f.write_text(json.dumps(data), encoding="utf8")
            stats["net"] += 1
            return data
        if r.status_code not in (429, 500, 502, 503, 504) and attempt > 3:
            raise RuntimeError(f"HTTP {r.status_code}: {path} {params}")
        # 429 = rate limited. iNaturalist throttles heavy users for a while: wait patiently.
        pause = min(900, 60 * 2 ** min(attempt - 1, 4))
        print(f"  HTTP {r.status_code} on {path} – waiting {pause}s (attempt {attempt})", file=sys.stderr, flush=True)
        time.sleep(pause)


def is_cached(path, params):
    key = hashlib.sha1((path + json.dumps(params, sort_keys=True)).encode()).hexdigest()
    return (CDIR / f"{key}.json").exists()


def stage_counts(tid):
    """Records per life stage for a species (one request). Returns {term_value_id: count} or None."""
    d = get("/observations/popular_field_values", {
        "taxon_id": tid, "place_id": PLACES, "quality_grade": QUALITY,
        "d1": f"{YEAR_START}-01-01", "d2": f"{YEAR_END}-12-31", "swlat": 24.5, "nelat": 72, **LNG})
    if d is None:
        return None
    out = {}
    try:
        for r in d.get("results", []):
            if r["controlled_attribute"]["id"] == 1:
                out[r["controlled_value"]["id"]] = r["count"]
    except (KeyError, TypeError):
        return None
    return out


def hist_params(taxon_id, stage, band):
    p = {
        "taxon_id": taxon_id, "place_id": PLACES, "quality_grade": QUALITY,
        "interval": "week", "date_field": "observed",
        "d1": f"{YEAR_START}-01-01", "d2": f"{YEAR_END}-12-31",
        "swlat": band["swlat"], "nelat": band["nelat"], **LNG,
    }
    if stage is not None:
        p.update(term_id=1, term_value_id=stage["term_value_id"])
    return p


def main():
    out = {}
    # 1. species list
    scp = {"taxon_id": PAPILIONOIDEA, "place_id": PLACES, "quality_grade": QUALITY,
           "verifiable": "true", "per_page": 500, "rank": "species"}
    sc = get("/observations/species_counts", scp)
    results = list(sc["results"])
    page = 2
    while len(results) < sc["total_results"] and (N_SPECIES is None or len(results) < N_SPECIES):
        results += get("/observations/species_counts", {**scp, "page": page})["results"]
        page += 1
    species = [r for r in results if r["taxon"]["rank"] == "species"]
    if N_SPECIES is not None:
        species = species[:N_SPECIES]
    out["species"] = [{"id": r["taxon"]["id"], "name": r["taxon"]["name"], "count": r["count"]} for r in species]
    ids = [s["id"] for s in out["species"]]
    print(f"{len(ids)} species")

    # 2. taxon details
    taxa = {}
    for i in range(0, len(ids), 30):
        chunk = ids[i:i + 30]
        d = get(f"/taxa/{','.join(map(str, chunk))}", {})
        for t in d["results"]:
            taxa[t["id"]] = t
    out["taxa"] = taxa

    # 3-5. per-species requests
    # observer-effort baseline first, so effort correction is available as early as possible
    jobs = [("hist", PAPILIONOIDEA, st, b) for st in STAGES + [None] for b in BANDS]
    for tid in ids:
        jobs.append(("lat", tid, None, None))
        fully_cached = all(is_cached("/observations/histogram", hist_params(tid, st, b)) for st in STAGES for b in BANDS)
        counts = None if fully_cached else stage_counts(tid)
        for st in STAGES:
            # skip the 4 band requests when a stage has too few records to draw a calendar
            if counts is not None and counts.get(st["term_value_id"], 0) < MIN_STAGE_RECORDS:
                continue
            for b in BANDS:
                jobs.append(("hist", tid, st, b))
    print(f"{len(jobs)} histogram / latitude jobs", flush=True)

    lat, hist = {}, {}
    t0 = time.time()
    for n, (kind, tid, st, b) in enumerate(jobs, 1):
        if kind == "lat":
            d = get("/observations", {"taxon_id": tid, "place_id": PLACES, "quality_grade": QUALITY,
                                      "order_by": "random", "per_page": 200,
                                      "swlat": 24.5, "nelat": 72, **LNG})
            if d is None:
                continue
            lat[tid] = [float(o["location"].split(",")[0]) for o in d["results"] if o.get("location")]
        else:
            d = get("/observations/histogram", hist_params(tid, st, b))
            if d is None:
                continue
            hist[f"{tid}|{st['key'] if st else 'all'}|{b['key']}"] = {
                k: v for k, v in d["results"]["week"].items() if v}
        if n % 50 == 0 or n == len(jobs):
            el = time.time() - t0
            print(f"{n}/{len(jobs)}  net={stats['net']} cached={stats['cached']}  {el/60:.1f} min", flush=True)
    out["lat"] = lat
    out["hist"] = hist
    RAW.mkdir(parents=True, exist_ok=True)
    (RAW / "inat.json").write_text(json.dumps(out), encoding="utf8")
    print("wrote", RAW / "inat.json")


if __name__ == "__main__":
    main()
