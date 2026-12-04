"""Fetch daily mean 2 m air temperature (ERA5 reanalysis, via the Open-Meteo
historical archive API) for sample points in each latitude band, 1991-2025.
Writes data/raw/climate.json: {band: {"dates": [...], "temps": [[point1...], ...]}}
"""
import json
import time

import requests

from config import CLIMATE_BASELINE, CLIMATE_POINTS, RAW, USER_AGENT, YEAR_END

URL = "https://archive-api.open-meteo.com/v1/archive"


def main():
    out = {}
    for band, pts in CLIMATE_POINTS.items():
        series = []
        dates = None
        for lat, lon in pts:
            for attempt in range(6):
                r = requests.get(URL, params={
                    "latitude": lat, "longitude": lon,
                    "start_date": f"{CLIMATE_BASELINE[0]}-01-01", "end_date": f"{YEAR_END}-12-31",
                    "daily": "temperature_2m_mean", "timezone": "UTC"},
                    headers={"User-Agent": USER_AGENT}, timeout=120)
                if r.status_code == 200:
                    break
                print("HTTP", r.status_code, "retrying"); time.sleep(20 * (attempt + 1))
            d = r.json()["daily"]
            dates = d["time"]
            series.append(d["temperature_2m_mean"])
            print(band, lat, lon, len(dates))
            time.sleep(2)
        out[band] = {"points": pts, "dates": dates, "temps": series}
    (RAW / "climate.json").write_text(json.dumps(out), encoding="utf8")
    print("wrote", RAW / "climate.json")


if __name__ == "__main__":
    main()
