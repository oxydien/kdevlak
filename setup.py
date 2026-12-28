#!/usr/bin/env python3
"""Initial project setup script for Kde vlak?.

- Verifies that the private git submodules (`trainmap-lib`, `gatherer`) are present.
- Fetches and converts `utils/data/czech-map.geojson` and
  `utils/data/czech-tracks.geojson` from the OpenStreetMap Overpass API.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "utils" / "data"
MAP_GEOJSON_PATH = DATA_DIR / "czech-map.geojson"
RAILS_GEOJSON_PATH = DATA_DIR / "czech-tracks.geojson"

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "kdevlak-setup/1.0 (+https://github.com/oxydien/kdevlak)"

COUNTRY_QUERY = """[out:json][timeout:60];
relation["ISO3166-1"="CZ"]["admin_level"="2"];
out geom;"""

RAILS_QUERY = """[out:json][timeout:120];
area["ISO3166-1"="CZ"]->.cz;
way["railway"="rail"]["usage"~"main|branch"](area.cz);
out geom;"""

REQUIRED_SUBMODULES = ("trainmap-lib", "gatherer")


def check_submodules() -> list[str]:
    """Return a list of missing/uninitialized submodule names."""
    missing: list[str] = []
    for name in REQUIRED_SUBMODULES:
        sub_dir = ROOT_DIR / name
        if not sub_dir.is_dir() or not (sub_dir / "Cargo.toml").is_file():
            missing.append(name)
    return missing


def query_overpass(query: str, timeout: int) -> dict:
    """Execute an Overpass QL query and return parsed JSON."""
    payload = urllib.parse.urlencode({"data": query}).encode("utf-8")
    req = urllib.request.Request(
        OVERPASS_URL,
        data=payload,
        headers={
            "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def stitch_outer_rings(ways: list[list[tuple[float, float]]]) -> list[list[list[float]]]:
    """Stitch unordered Overpass outer way segments into closed GeoJSON rings."""
    remaining = [list(w) for w in ways if len(w) >= 2]
    rings: list[list[list[float]]] = []

    while remaining:
        current = remaining.pop(0)
        changed = True
        while changed and current[0] != current[-1]:
            changed = False
            start = current[0]
            end = current[-1]
            for idx, seg in enumerate(remaining):
                if seg[0] == end:
                    current.extend(seg[1:])
                    remaining.pop(idx)
                    changed = True
                    break
                if seg[-1] == end:
                    current.extend(reversed(seg[:-1]))
                    remaining.pop(idx)
                    changed = True
                    break
                if seg[-1] == start:
                    current = seg[:-1] + current
                    remaining.pop(idx)
                    changed = True
                    break
                if seg[0] == start:
                    current = list(reversed(seg[1:])) + current
                    remaining.pop(idx)
                    changed = True
                    break

        if len(current) >= 3:
            if current[0] != current[-1]:
                current.append(current[0])
            rings.append([[lon, lat] for lon, lat in current])

    return rings


def overpass_country_to_geojson(data: dict) -> dict:
    """Convert Overpass relation geometry into a GeoJSON Polygon FeatureCollection."""
    outer_ways: list[list[tuple[float, float]]] = []
    props: dict = {}

    for el in data.get("elements", []):
        if el.get("type") != "relation":
            continue
        props = el.get("tags", {})
        for member in el.get("members", []):
            if member.get("type") == "way" and member.get("role", "outer") == "outer":
                geom = member.get("geometry") or []
                pts = [(pt["lon"], pt["lat"]) for pt in geom if "lon" in pt and "lat" in pt]
                if len(pts) >= 2:
                    outer_ways.append(pts)

    rings = stitch_outer_rings(outer_ways)
    if not rings:
        raise RuntimeError("No outer boundary rings found in Overpass response.")

    features = [
        {
            "type": "Feature",
            "properties": props,
            "geometry": {
                "type": "Polygon",
                "coordinates": [ring],
            },
        }
        for ring in rings
    ]
    return {"type": "FeatureCollection", "features": features}


def overpass_rails_to_geojson(data: dict) -> dict:
    """Convert Overpass rail ways into a GeoJSON LineString FeatureCollection."""
    features: list[dict] = []
    for el in data.get("elements", []):
        if el.get("type") != "way":
            continue
        geom = el.get("geometry") or []
        coords = [[pt["lon"], pt["lat"]] for pt in geom if "lon" in pt and "lat" in pt]
        if len(coords) < 2:
            continue
        features.append(
            {
                "type": "Feature",
                "id": f"way/{el.get('id')}",
                "properties": el.get("tags", {}),
                "geometry": {
                    "type": "LineString",
                    "coordinates": coords,
                },
            }
        )

    if not features:
        raise RuntimeError("No rail LineString features found in Overpass response.")

    return {"type": "FeatureCollection", "features": features}


def write_geojson(path: Path, geojson: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".geojson.tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(geojson, f, separators=(",", ":"))
    tmp.replace(path)


def main() -> int:
    parser = argparse.ArgumentParser(description="Initial setup for Kde vlak?")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-download GeoJSON files even if they already exist.",
    )
    parser.add_argument(
        "--skip-submodules",
        action="store_true",
        help="Continue even if private submodules (`trainmap-lib`, `gatherer`) are missing.",
    )
    args = parser.parse_args()

    missing = check_submodules()
    if missing:
        print(
            f"Missing git submodule(s): {', '.join(missing)}",
            file=sys.stderr,
        )
        print(
            "These are private repositories. If you do not have access to them, "
            "you cannot build the full backend.",
            file=sys.stderr,
        )
        print(
            "If you do have access, run: git submodule update --init --recursive",
            file=sys.stderr,
        )
        if not args.skip_submodules:
            return 1
    else:
        print(f"Submodules OK: {', '.join(REQUIRED_SUBMODULES)}")

    try:
        if args.force or not MAP_GEOJSON_PATH.is_file():
            print(f"Fetching Czech Republic outline -> {MAP_GEOJSON_PATH.relative_to(ROOT_DIR)}...")
            raw_country = query_overpass(COUNTRY_QUERY, timeout=90)
            country_geo = overpass_country_to_geojson(raw_country)
            write_geojson(MAP_GEOJSON_PATH, country_geo)
            print(f"Saved {len(country_geo['features'])} polygon feature(s).")
        else:
            print(f"Already exists: {MAP_GEOJSON_PATH.relative_to(ROOT_DIR)} (use --force to refresh)")

        if args.force or not RAILS_GEOJSON_PATH.is_file():
            print(f"Fetching Czech railway tracks -> {RAILS_GEOJSON_PATH.relative_to(ROOT_DIR)}...")
            raw_rails = query_overpass(RAILS_QUERY, timeout=150)
            rails_geo = overpass_rails_to_geojson(raw_rails)
            write_geojson(RAILS_GEOJSON_PATH, rails_geo)
            print(f"Saved {len(rails_geo['features'])} rail feature(s).")
        else:
            print(f"Already exists: {RAILS_GEOJSON_PATH.relative_to(ROOT_DIR)} (use --force to refresh)")
    except (urllib.error.URLError, TimeoutError, RuntimeError, json.JSONDecodeError) as exc:
        print(f"Error fetching GeoJSON data: {exc}", file=sys.stderr)
        return 1

    print("\nSetup complete. Next steps:")
    print("  1. Build frontend: cd client && npm install && npm run build")
    print("  2. Run backend:    cargo run --manifest-path server/Cargo.toml")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
