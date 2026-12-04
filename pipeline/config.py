"""Shared configuration for the Chrysalis data pipeline."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CACHE = ROOT / "data" / "cache"
OUT = ROOT / "app" / "public" / "data"

INAT = "https://api.inaturalist.org/v1"
USER_AGENT = "chrysalis-infoviz-course-project (educational, non-commercial)"
REQUEST_DELAY_S = 1.5            # iNaturalist asks for <= ~60 requests / minute; stay well under

PAPILIONOIDEA = 47224           # all butterflies
PLACES = "1,6712"               # United States + Canada
N_SPECIES = None                # None = every butterfly species with research-grade records
QUALITY = "research"

YEAR_START, YEAR_END = 2012, 2025   # complete years with meaningful iNat coverage
EARLY = (2012, 2018)                # "early" period for calendar comparison
LATE = (2019, 2025)                 # "recent" period

# iNaturalist controlled term 1 = Life Stage
STAGES = [  # ordered by life cycle
    {"key": "egg",   "label": "Egg",   "term_value_id": 7},
    {"key": "larva", "label": "Larva", "term_value_id": 6},
    {"key": "pupa",  "label": "Pupa",  "term_value_id": 4},
    {"key": "adult", "label": "Adult", "term_value_id": 2},
]

# Latitude bands across the US + Canada (Hawaii excluded by swlat)
BANDS = [
    {"key": "b1", "label": "South (24.5–33°N)",     "swlat": 24.5, "nelat": 33},
    {"key": "b2", "label": "Mid-South (33–39°N)",   "swlat": 33,   "nelat": 39},
    {"key": "b3", "label": "Mid-North (39–45°N)",   "swlat": 39,   "nelat": 45},
    {"key": "b4", "label": "North (45°N+)",         "swlat": 45,   "nelat": 72},
]
LNG = {"swlng": -170, "nelng": -50}

# ERA5 sample points (lat, lon) spread across each band, land only
CLIMATE_POINTS = {
    "b1": [(28.0, -81.6), (30.6, -91.1), (30.3, -97.7), (32.2, -110.9), (32.8, -116.9), (31.5, -84.0)],
    "b2": [(35.8, -78.6), (36.2, -86.8), (35.5, -97.5), (35.1, -106.6), (37.5, -121.0), (34.0, -84.4)],
    "b3": [(42.4, -73.8), (40.0, -83.0), (41.6, -93.6), (40.0, -105.3), (44.0, -121.3), (40.8, -77.9)],
    "b4": [(45.5, -69.0), (46.5, -84.4), (46.9, -96.8), (46.9, -110.5), (47.6, -122.3), (53.5, -113.5), (45.4, -75.7)],
}
CLIMATE_BASELINE = (1991, 2020)
SPRING_MONTHS = (3, 4, 5)
