"""Build the original ReelLife map with its catch-level data contract."""
import argparse
import calendar
from datetime import date, datetime
import json
from pathlib import Path
import shutil
from urllib.parse import urlsplit
from urllib.request import urlopen
from zoneinfo import ZoneInfo

from collect import collect_year

ROOT = Path(__file__).resolve().parent
ARCHIVE = "https://reellife.no/wp-content/uploads/namsen-map/"
# Only published map fields may leave the build. Never serialize raw API objects.
FIELDS = set("""
lat lon weight beat_name Year MonthNum MonthLabel date length day_period_of_catch day_period
light_condition WaterLevel_Value WaterLevel_Trend WaterFlow_Value WaterFlow_Trend
Temperature_Value Temperature_Trend weather_air_temperature weather_max_air_temperature
weather_wind_speed weather_max_wind_speed weather_precipitation weather_precipitation_6h
weather_relative_humidity roll3_weather_air_temperature roll3_weather_precipitation
roll3_weather_relative_humidity roll3_weather_wind_speed catch_weather_tags moon_phase moon_direction
high_tide_1_time high_tide_1_value high_tide_2_time high_tide_2_value low_tide_1_time low_tide_1_value
low_tide_2_time low_tide_2_value fish_type equipment boat image id equipment_id fish_type_id
""".split())
FIELDS.update(f"{period}_{metric}" for period in ("Morning", "Afternoon", "Evening", "Night")
              for metric in ("temperature_2m", "cloud_cover", "wind_speed_10m"))


def archive_rows(directory, filename, variable):
    if directory:
        text = (directory / filename).read_text(encoding="utf-8-sig")
    else:
        with urlopen(ARCHIVE + filename, timeout=120) as response:
            text = response.read().decode("utf-8-sig")
    assignment, separator, payload = text.partition("=")
    if not separator or assignment.strip() != "window." + variable:
        raise ValueError("Unexpected data format in " + filename)
    rows = json.loads(payload.strip().removesuffix(";"))
    if not isinstance(rows, list) or not rows:
        raise ValueError("Empty or invalid archive: " + filename)
    return rows


def write_rows(path, variable, rows):
    with path.open("w", encoding="utf-8") as output:
        output.write("window." + variable + " = ")
        json.dump(rows, output, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        output.write(";\n")


def catch_record(raw, beat, position, previous):
    day = date.fromisoformat(raw["date"])
    # Environmental values belong to the archived catch's date and location.
    same_event = previous and previous["date"] == raw["date"] and previous["beat_name"] == beat
    row = previous.copy() if same_event else {}
    for key in ("id", "weight", "length", "boat", "fish_type_id", "equipment_id"):
        row[key] = raw.get(key)
    for key in ("fish_type", "equipment"):
        item = raw.get(key) or {}
        row[key] = {k: item[k] for k in ("id", "name", "name_no", "slug") if k in item}
    image = raw.get("image")
    row["image"] = image if isinstance(image, str) and urlsplit(image).scheme == "https" else None
    row.update(date=day.isoformat(), Year=day.year, MonthNum=day.month,
               MonthLabel=calendar.month_abbr[day.month], beat_name=beat,
               lat=position[0], lon=position[1])
    time = raw.get("time_of_day")
    if time:
        hour = int(time.split(":")[0])
        row["day_period_of_catch"] = ("Night", "Morning", "Afternoon", "Evening")[hour // 6]
    return row


def build(directory=None, refresh=False):
    rows = archive_rows(directory, "catch_data.js", "CATCH_DATA")
    for row in rows:
        for key in row.keys() - FIELDS:
            del row[key]
    labels = archive_rows(directory, "beat_labels.js", "BEAT_LABELS")
    labels = [{k: label[k] for k in ("beat_name", "lat", "lon")} for label in labels]
    positions = {r["beat_name"]: (r["lat"], r["lon"]) for r in labels}
    if set(positions) != {r["beat_name"] for r in rows}:
        raise ValueError("Archive catch and label files cover different beats")
    if refresh:
        ids = json.loads((ROOT / "data/beat_ids.json").read_text(encoding="utf-8"))
        if set(ids.values()) != set(positions):
            raise ValueError("Update beat IDs before publishing a changed archive")
        first_year = max(r["Year"] for r in rows)
        history = [r for r in rows if r["Year"] < first_year]
        lookup = {int(r["id"]): r for r in rows if r["Year"] >= first_year}
        def accept(raw, beat):
            history.append(catch_record(raw, beat, positions[beat], lookup.get(int(raw["id"]))))
        for year in range(first_year, datetime.now(ZoneInfo("Europe/Oslo")).year + 1):
            counts, _ = collect_year(year, ids, on_catch=accept)
            if year == first_year and not counts:
                raise ValueError("Missing seed season in live register")
        rows = history
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    write_rows(out / "catch_data.js", "CATCH_DATA", rows)
    write_rows(out / "beat_labels.js", "BEAT_LABELS", labels)
    shutil.copytree(ROOT / "full-map", out, dirs_exist_ok=True)
    # Keep the standalone map address stable and give the site root its landing page.
    (out / "index.html").replace(out / "namsen.html")
    shutil.copytree(ROOT / "site", out, dirs_exist_ok=True)
    home = out / "index.html"
    content = home.read_text(encoding="utf-8")
    years = {r["Year"] for r in rows if r.get("Year")}
    for key, value in (("BEATS", len(labels)), ("CATCHES", len(rows)), ("YEARS", len(years))):
        content = content.replace("{{" + key + "}}", f"{value:,}")
    home.write_text(content, encoding="utf-8")
    print(f"Full beat map: {len(rows):,} catches across {len(labels)} beats.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive-dir", type=Path, help="Local directory containing both WordPress data exports")
    parser.add_argument("--refresh", action="store_true", help="Replace recent seasons with validated live catches")
    args = parser.parse_args()
    build(args.archive_dir, args.refresh)
