"""Collect the mapped Namsen beats from Elveguiden's paginated catch register."""
from collections import Counter
from datetime import date
import json
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

API_URL = "https://api.elveguiden.no/api/v2/catches/latest-catches"


def fetch_page(year, page):
    payload = {
        "river_id": 127, "year": year, "page": page, "limit": 50,
        "orderBy": "id", "order": "asc", "boat_filter": [],
        "equipment_filter": [], "fish_type_filter": [], "catch_release_filter": [],
    }
    request = Request(API_URL, json.dumps(payload).encode(), headers={
        "Content-Type": "application/json", "Accept": "application/json",
        "User-Agent": "ReelLife-Namsen-Map/1.0",
    })
    for attempt in range(4):
        try:
            with urlopen(request, timeout=40) as response:
                result = json.load(response)
            if result.get("success") is False:
                raise ValueError("Elveguiden reported an unsuccessful request")
            return result["data"]["catches"]
        except (HTTPError, URLError, TimeoutError) as exc:
            delay = 2 ** attempt
            if isinstance(exc, HTTPError):
                if exc.code not in (408, 429, 500, 502, 503, 504):
                    raise
                retry_after = exc.headers.get("Retry-After", "")
                if retry_after.isdecimal():
                    delay = max(delay, int(retry_after))
            if attempt == 3 or delay > 120:
                raise
            time.sleep(delay)


def collect_year(year, beats, fetch=fetch_page, pause=0.25, on_catch=None):
    counts, unmapped = Counter(), Counter()
    seen = set()
    latest = None
    page = 1
    expected = None
    while True:
        result = fetch(year, page)
        metadata = tuple(int(result[k]) for k in ("total", "last_page", "per_page"))
        total, last, size = metadata
        if (expected is not None and metadata != expected) or int(result["current_page"]) != page:
            raise ValueError(f"{year}: source pagination changed at page {page}. Retry the build.")
        expected = metadata
        if size < 1 or total < 0 or last != max(1, (total + size - 1) // size):
            raise ValueError(f"{year}: inconsistent pagination")
        if page == 1 or page % 10 == 0:
            print(f"{year}: reading page {page}/{last}", flush=True)
        rows = result["data"]
        if not isinstance(rows, list) or len(rows) != min(size, total - len(seen)):
            raise ValueError(f"{year}: incomplete page {page}")
        for row in rows:
            catch_id = int(row["id"])
            day = date.fromisoformat(row["date"])
            if catch_id in seen or day.year != year or int(row["river_id"]) != 127:
                raise ValueError(f"{year}: duplicate ID or record outside request")
            seen.add(catch_id)
            if int(row["no_catch"]) or int(row["removed"]):
                continue
            beat_id = str(row["beat_id"])
            if beat_id not in beats:
                unmapped[beat_id] += 1
                continue
            species = (row["fish_type"] or {}).get("name") or "Unknown"
            if on_catch is not None:
                on_catch(row, beats[beat_id])
            counts[beats[beat_id], year, species] += 1
            latest = max(latest, day) if latest else day
        if page == last:
            break
        page += 1
        time.sleep(pause)
    print(f"{year}: checked {len(seen)} source records, mapped {sum(counts.values())}, "
          f"outside mapped beats {sum(unmapped.values())}", flush=True)
    return counts, latest


def refresh(seed, beats, through_year, fetch=fetch_page, pause=0.25):
    # Each clean Amplify checkout starts with the same historical snapshot.
    # Replace every season from its last (possibly incomplete) season onward.
    first = date.fromisoformat(seed["latestCatch"]).year
    if through_year < first or set(beats.values()) != {row["name"] for row in seed["beats"]}:
        raise ValueError("Historical snapshot and beat configuration disagree")
    counts = [r for r in seed["counts"] if r[1] < first]
    latest = None
    for year in range(first, through_year + 1):
        current, day = collect_year(year, beats, fetch, pause)
        if year == first and not current:
            raise ValueError("Source returned no mapped catches for the known seed season")
        counts.extend([b, y, s, n] for (b, y, s), n in current.items())
        if day:
            latest = day
    return dict(seed, counts=sorted(counts), latestCatch=latest.isoformat())
