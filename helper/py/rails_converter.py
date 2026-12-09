import json
import math
from collections import defaultdict

from shapely.geometry import LineString, MultiLineString
from shapely.ops import linemerge

# ---------------------------------------------------------------- settings

"""
WHERE TO GET INPUT DATA:
https://overpass-turbo.eu/index.html

czech-map.geojson search query:
[out:json][timeout:25];
	relation["ISO3166-1"="CZ"]["admin_level"="2"];
	out geom;

czech-tracks.geojson search query:
[out:json][timeout:60];
	area["ISO3166-1"="CZ"]->.cz;
	way["railway"="rail"]["usage"~"main|branch"](area.cz);
	out geom;
"""

RAILS_INPUT = "../data/czech-tracks.geojson"
COUNTRY_INPUT = "../data/czech-map.geojson"
RAILS_OUTPUT = "rails.svg"
OUTLINE_OUTPUT = "outline.svg"

SVG_WIDTH = 2000          # height is computed automatically from the outline
PADDING = 10
BACKGROUND = None         # e.g. "#ffffff"; only applied to the outline SVG (bottom layer)

# simplification tolerances in SVG pixels (higher = more low-poly)
RAILS_TOLERANCE_PX = 0.8
OUTLINE_TOLERANCE_PX = 1.5

# outline style
OUTLINE_COLOR = "#555555"
OUTLINE_STROKE = 1.5

# (minimum maxspeed in km/h, color), ascending order
SPEED_TIERS = [
    (0,   "#524f67"),
    (80,  "#9ccfd8"),
    (120, "#c4a7e7"),
    (160, "#ad71d6"),
]
NO_SPEED_COLOR = "#c8c8c8"   # features without a parsable maxspeed

BASE_STROKE = 0.8            # rail stroke width for 1 passenger line
STROKE_STEP = 0.6            # extra width per additional passenger line
MAX_STROKE = 3.0


def keep(props):
    """Return False to drop a rail feature. Currently everything is kept."""
    return True
# ------------------------------------------------------------------------


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def parse_int(value):
    try:
        return int(str(value).strip())
    except (ValueError, TypeError):
        return None


def style_for(props):
    speed = parse_int(props.get("maxspeed"))
    if speed is None:
        rank, color = -1, NO_SPEED_COLOR
    else:
        rank, color = 0, SPEED_TIERS[0][1]
        for i, (min_speed, c) in enumerate(SPEED_TIERS):
            if speed >= min_speed:
                rank, color = i, c

    lines = parse_int(props.get("passenger_lines")) or 1
    width = min(MAX_STROKE, BASE_STROKE + STROKE_STEP * (max(lines, 1) - 1))
    return rank, color, round(width, 2)


def svg_header(width, height, background):
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">'
    ]
    if background:
        out.append(f'<rect width="100%" height="100%" fill="{background}"/>')
    return out


def fmt(points):
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


def main():
    # ---- outline (defines bounds and projection for both files)
    country = load_json(COUNTRY_INPUT)
    rings = []
    for feat in country["features"]:
        geom = feat.get("geometry") or {}
        if geom.get("type") == "Polygon":
            rings.append(geom["coordinates"][0])   # outer ring only, no holes
    if not rings:
        raise SystemExit("No Polygon found in the country file.")

    lons = [c[0] for ring in rings for c in ring]
    lats = [c[1] for ring in rings for c in ring]
    min_lon, max_lon = min(lons), max(lons)
    min_lat, max_lat = min(lats), max(lats)

    kx = math.cos(math.radians((min_lat + max_lat) / 2))
    scale = (SVG_WIDTH - 2 * PADDING) / ((max_lon - min_lon) * kx)
    height = round((max_lat - min_lat) * scale + 2 * PADDING)

    def project(lon, lat):
        return (
            PADDING + (lon - min_lon) * kx * scale,
            PADDING + (max_lat - lat) * scale,
        )

    # ---- write outline SVG
    out = svg_header(SVG_WIDTH, height, BACKGROUND)
    out.append(
        f'<g fill="none" stroke="{OUTLINE_COLOR}" stroke-width="{OUTLINE_STROKE}" '
        f'stroke-linejoin="round" stroke-linecap="round">'
    )
    outline_before = outline_after = 0
    for ring in rings:
        pts = [project(lon, lat) for lon, lat in ring]
        outline_before += len(pts)
        s = LineString(pts).simplify(OUTLINE_TOLERANCE_PX, preserve_topology=False)
        coords = list(s.coords)
        if coords and coords[0] == coords[-1]:
            coords = coords[:-1]          # drop closing point, Z closes the path
        if len(coords) < 3:
            continue
        outline_after += len(coords)
        out.append(f'<path d="M{fmt(coords)}Z"/>')
    out.append("</g></svg>")
    with open(OUTLINE_OUTPUT, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    print(f"outline points: {outline_before} -> {outline_after}")
    print(f"wrote {OUTLINE_OUTPUT} ({SVG_WIDTH}x{height})")

    # ---- rails
    rails = load_json(RAILS_INPUT)
    items = []
    for feat in rails["features"]:
        geom = feat.get("geometry") or {}
        if geom.get("type") != "LineString":
            continue
        props = feat.get("properties") or {}
        if not keep(props):
            continue
        coords = geom["coordinates"]
        if len(coords) < 2:
            continue
        items.append((props, coords))

    if not items:
        raise SystemExit("No rail features left after filtering.")

    groups = defaultdict(list)
    for props, coords in items:
        groups[style_for(props)].append([project(lon, lat) for lon, lat in coords])

    out = svg_header(SVG_WIDTH, height, None)   # rails SVG stays transparent
    out.append('<g fill="none" stroke-linecap="round" stroke-linejoin="round">')

    rails_before = sum(len(c) for _, c in items)
    rails_after = 0

    # slow lines first, fastest last (on top); thin before thick
    for (rank, color, width), lines in sorted(
        groups.items(), key=lambda kv: (kv[0][0], kv[0][2])
    ):
        merged = linemerge(MultiLineString([LineString(l) for l in lines]))
        geoms = merged.geoms if hasattr(merged, "geoms") else [merged]

        parts = []
        for g in geoms:
            s = g.simplify(RAILS_TOLERANCE_PX, preserve_topology=False)
            if s.is_empty or len(s.coords) < 2:
                continue
            rails_after += len(s.coords)
            parts.append("M" + fmt(s.coords))

        if parts:
            out.append(
                f'<path stroke="{color}" stroke-width="{width}" d="{"".join(parts)}"/>'
            )

    out.append("</g></svg>")
    with open(RAILS_OUTPUT, "w", encoding="utf-8") as f:
        f.write("\n".join(out))

    print(f"{len(items)} rail features, {len(groups)} style groups")
    print(f"rail points: {rails_before} -> {rails_after}")
    print(f"wrote {RAILS_OUTPUT} ({SVG_WIDTH}x{height})")


if __name__ == "__main__":
    main()
