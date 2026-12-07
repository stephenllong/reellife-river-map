"""Build a static Namsen map. Optionally refresh its public summary from a local export."""
import argparse
import ast
from collections import Counter, defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo
import json
import math
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "data" / "namsen.json"


def summarize(path):
    text = path.read_text(encoding="utf-8-sig").strip()
    prefix = "window.CATCH_DATA ="
    if not text.startswith(prefix):
        raise ValueError("Expected a Namsen window.CATCH_DATA export")
    catches = json.loads(text[len(prefix):].strip().removesuffix(";"))
    if not isinstance(catches, list) or not catches:
        raise ValueError("Empty or invalid catch export")
    groups = Counter()
    locations = defaultdict(Counter)
    latest = date.min
    for row in catches:
        day = date.fromisoformat(row["date"])
        beat = row["beat_name"]
        if not isinstance(beat, str) or not beat.strip():
            raise ValueError("Missing beat name")
        species = row.get("fish_type")
        if isinstance(species, str) and species.lstrip().startswith("{"):
            species = ast.literal_eval(species)
        if isinstance(species, dict):
            species = species.get("name")
        groups[beat, day.year, species or "Unknown"] += 1
        lat, lon = float(row["lat"]), float(row["lon"])
        if not (math.isfinite(lat) and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"Invalid coordinates for {beat}")
        locations[beat][lat, lon] += 1
        latest = max(day, latest)
    return {
        "river": "Namsen", "latestCatch": latest.isoformat(),
        "beats": [{"name": b, "position": locations[b].most_common(1)[0][0]} for b in sorted(locations)],
        "counts": [[b, y, s, n] for (b, y, s), n in sorted(groups.items())],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--refresh", action="store_true", help="Collect Namsen catches and build the live map")
    modes.add_argument("--input", type=Path, help="Existing catch_data.js from the private updater")
    args = parser.parse_args()
    if args.input:
        summary = summarize(args.input)
        temp = SOURCE.with_suffix(".tmp")
        temp.write_text(json.dumps(summary, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        temp.replace(SOURCE)
    summary = json.loads(SOURCE.read_text(encoding="utf-8"))
    if args.refresh:
        from collect import refresh
        beats = json.loads((ROOT / "data" / "beat_ids.json").read_text(encoding="utf-8"))
        summary = refresh(summary, beats, datetime.now(ZoneInfo("Europe/Oslo")).year)
    out = ROOT / "dist"
    shutil.copytree(ROOT / "web", out, dirs_exist_ok=True)
    if args.refresh:
        temp = out / "namsen.tmp"
        temp.write_text(json.dumps(summary, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        temp.replace(out / SOURCE.name)
    else:
        shutil.copy2(SOURCE, out / SOURCE.name)
    print(f"Built {len(summary['beats'])} beats and {sum(row[3] for row in summary['counts']):,} recorded catches")


if __name__ == "__main__":
    main()
