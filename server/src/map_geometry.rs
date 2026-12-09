use crate::models::{MapQuality, MapVectorData, RailLayer};
use serde_json::Value;
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::Path;

const SVG_WIDTH: f64 = 2000.0;
const PADDING: f64 = 10.0;

fn tolerances_for(quality: MapQuality) -> (f64, f64, usize) {
    match quality {
        MapQuality::Low => (1.6, 2.5, 1),
        MapQuality::Medium => (0.6, 1.0, 1),
        MapQuality::High => (0.15, 0.3, 2),
    }
}

const OUTLINE_COLOR: &str = "#555555";
const OUTLINE_STROKE: f64 = 1.5;

const SPEED_TIERS: &[(i64, &str)] = &[
    (0, "#524f67"),
    (80, "#9ccfd8"),
    (120, "#c4a7e7"),
    (160, "#ad71d6"),
];
const NO_SPEED_COLOR: &str = "#c8c8c8";

const BASE_STROKE: f64 = 0.8;
const STROKE_STEP: f64 = 0.6;
const MAX_STROKE: f64 = 3.0;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Point {
    x: f64,
    y: f64,
}

fn parse_int_val(val: Option<&Value>) -> Option<i64> {
    let val = val?;
    if let Some(n) = val.as_i64() {
        return Some(n);
    }
    if let Some(s) = val.as_str() {
        return s.trim().parse::<i64>().ok();
    }
    None
}

fn style_for(props: Option<&serde_json::Map<String, Value>>) -> (i32, &'static str, i32) {
    let speed = props.and_then(|p| parse_int_val(p.get("maxspeed")));
    let (rank, color) = match speed {
        None => (-1, NO_SPEED_COLOR),
        Some(s) => {
            let mut best = (0, SPEED_TIERS[0].1);
            for (i, &(min_speed, c)) in SPEED_TIERS.iter().enumerate() {
                if s >= min_speed {
                    best = (i as i32, c);
                }
            }
            best
        }
    };

    let lines = props
        .and_then(|p| parse_int_val(p.get("passenger_lines")))
        .unwrap_or(1)
        .max(1);
    let width = (BASE_STROKE + STROKE_STEP * (lines - 1) as f64).min(MAX_STROKE);
    // Store width in hundredths of a pixel for exact sorting/grouping keys
    let width_cents = (width * 100.0).round() as i32;
    (rank, color, width_cents)
}

fn extract_coords(val: &Value) -> Vec<(f64, f64)> {
    val.as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|c| {
                    let pair = c.as_array()?;
                    let lon = pair.first()?.as_f64()?;
                    let lat = pair.get(1)?.as_f64()?;
                    Some((lon, lat))
                })
                .collect()
        })
        .unwrap_or_default()
}

fn perpendicular_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len_sq = dx * dx + dy * dy;
    if len_sq == 0.0 {
        let px = p.x - a.x;
        let py = p.y - a.y;
        return (px * px + py * py).sqrt();
    }
    ((p.x - a.x) * dy - (p.y - a.y) * dx).abs() / len_sq.sqrt()
}

/// Douglas-Peucker polyline simplification (equivalent to Shapely's `simplify`).
fn simplify(points: &[Point], tolerance: f64) -> Vec<Point> {
    if points.len() <= 2 || tolerance <= 0.0 {
        return points.to_vec();
    }

    let mut keep = vec![false; points.len()];
    keep[0] = true;
    keep[points.len() - 1] = true;

    let mut stack = vec![(0usize, points.len() - 1)];
    while let Some((start, end)) = stack.pop() {
        if end <= start + 1 {
            continue;
        }
        let a = points[start];
        let b = points[end];
        let mut max_dist = 0.0;
        let mut max_idx = start;

        for (i, &p) in points.iter().enumerate().take(end).skip(start + 1) {
            let d = perpendicular_distance(p, a, b);
            if d > max_dist {
                max_dist = d;
                max_idx = i;
            }
        }

        if max_dist > tolerance {
            keep[max_idx] = true;
            stack.push((start, max_idx));
            stack.push((max_idx, end));
        }
    }

    points
        .iter()
        .enumerate()
        .filter_map(|(i, &p)| keep[i].then_some(p))
        .collect()
}

fn quantize(p: Point) -> (i64, i64) {
    ((p.x * 1e6).round() as i64, (p.y * 1e6).round() as i64)
}

/// Merge connected polylines sharing endpoints (equivalent to `shapely.ops.linemerge`).
fn merge_lines(lines: Vec<Vec<Point>>) -> Vec<Vec<Point>> {
    if lines.is_empty() {
        return Vec::new();
    }

    let mut adj: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
    for (idx, line) in lines.iter().enumerate() {
        if line.len() < 2 {
            continue;
        }
        let start = quantize(*line.first().unwrap());
        let end = quantize(*line.last().unwrap());
        adj.entry(start).or_default().push(idx);
        if end != start {
            adj.entry(end).or_default().push(idx);
        }
    }

    let mut used = vec![false; lines.len()];
    let mut merged = Vec::new();

    for start_idx in 0..lines.len() {
        if used[start_idx] || lines[start_idx].len() < 2 {
            continue;
        }
        used[start_idx] = true;
        let mut chain: VecDeque<Point> = lines[start_idx].iter().copied().collect();

        // Extend forward from chain back
        loop {
            let back_key = quantize(*chain.back().unwrap());
            let next_idx = adj
                .get(&back_key)
                .and_then(|candidates| candidates.iter().copied().find(|&i| !used[i]));
            let Some(idx) = next_idx else {
                break;
            };
            used[idx] = true;
            let seg = &lines[idx];
            if quantize(*seg.first().unwrap()) == back_key {
                for &pt in seg.iter().skip(1) {
                    chain.push_back(pt);
                }
            } else {
                for &pt in seg.iter().rev().skip(1) {
                    chain.push_back(pt);
                }
            }
        }

        // Extend backward from chain front
        loop {
            let front_key = quantize(*chain.front().unwrap());
            let prev_idx = adj
                .get(&front_key)
                .and_then(|candidates| candidates.iter().copied().find(|&i| !used[i]));
            let Some(idx) = prev_idx else {
                break;
            };
            used[idx] = true;
            let seg = &lines[idx];
            if quantize(*seg.last().unwrap()) == front_key {
                for &pt in seg.iter().rev().skip(1) {
                    chain.push_front(pt);
                }
            } else {
                for &pt in seg.iter().skip(1) {
                    chain.push_front(pt);
                }
            }
        }

        merged.push(chain.into_iter().collect());
    }

    merged
}

fn format_points(points: &[Point], decimals: usize) -> String {
    let mut out = String::with_capacity(points.len() * 14);
    for (i, p) in points.iter().enumerate() {
        if i > 0 {
            out.push(' ');
        }
        use std::fmt::Write;
        let _ = write!(out, "{1:.0$},{2:.0$}", decimals, p.x, p.y);
    }
    out
}

pub fn build_map_vector_data(
    country_path: &Path,
    rails_path: &Path,
    quality: MapQuality,
) -> Result<MapVectorData, String> {
    let (rails_tol, outline_tol, decimals) = tolerances_for(quality);
    let country_raw = fs::read_to_string(country_path)
        .map_err(|e| format!("Failed to read country GeoJSON {}: {e}", country_path.display()))?;
    let country: Value = serde_json::from_str(&country_raw)
        .map_err(|e| format!("Failed to parse country GeoJSON: {e}"))?;

    let mut rings: Vec<Vec<(f64, f64)>> = Vec::new();
    if let Some(features) = country.get("features").and_then(Value::as_array) {
        for feat in features {
            let geom = match feat.get("geometry") {
                Some(g) if !g.is_null() => g,
                _ => continue,
            };
            if geom.get("type").and_then(Value::as_str) == Some("Polygon") {
                if let Some(outer) = geom
                    .get("coordinates")
                    .and_then(Value::as_array)
                    .and_then(|c| c.first())
                {
                    let ring = extract_coords(outer);
                    if !ring.is_empty() {
                        rings.push(ring);
                    }
                }
            }
        }
    }

    if rings.is_empty() {
        return Err("No Polygon found in the country GeoJSON file.".to_string());
    }

    let mut min_lon = f64::INFINITY;
    let mut max_lon = f64::NEG_INFINITY;
    let mut min_lat = f64::INFINITY;
    let mut max_lat = f64::NEG_INFINITY;

    for ring in &rings {
        for &(lon, lat) in ring {
            min_lon = min_lon.min(lon);
            max_lon = max_lon.max(lon);
            min_lat = min_lat.min(lat);
            max_lat = max_lat.max(lat);
        }
    }

    let kx = ((min_lat + max_lat) / 2.0).to_radians().cos();
    let scale = (SVG_WIDTH - 2.0 * PADDING) / ((max_lon - min_lon) * kx);
    let height = ((max_lat - min_lat) * scale + 2.0 * PADDING).round();

    let project = |lon: f64, lat: f64| -> Point {
        Point {
            x: PADDING + (lon - min_lon) * kx * scale,
            y: PADDING + (max_lat - lat) * scale,
        }
    };

    let mut outline_paths = Vec::new();
    for ring in &rings {
        let pts: Vec<Point> = ring.iter().map(|&(lon, lat)| project(lon, lat)).collect();
        let mut coords = simplify(&pts, outline_tol);
        if coords.len() >= 2 && coords.first() == coords.last() {
            coords.pop();
        }
        if coords.len() < 3 {
            continue;
        }
        outline_paths.push(format!("M{}Z", format_points(&coords, decimals)));
    }

    let rails_raw = fs::read_to_string(rails_path)
        .map_err(|e| format!("Failed to read rails GeoJSON {}: {e}", rails_path.display()))?;
    let rails: Value = serde_json::from_str(&rails_raw)
        .map_err(|e| format!("Failed to parse rails GeoJSON: {e}"))?;

    let mut groups: HashMap<(i32, &'static str, i32), Vec<Vec<Point>>> = HashMap::new();
    let mut feature_count = 0usize;

    if let Some(features) = rails.get("features").and_then(Value::as_array) {
        for feat in features {
            let geom = match feat.get("geometry") {
                Some(g) if !g.is_null() => g,
                _ => continue,
            };
            if geom.get("type").and_then(Value::as_str) != Some("LineString") {
                continue;
            }
            let Some(raw_coords) = geom.get("coordinates") else {
                continue;
            };
            let coords = extract_coords(raw_coords);
            if coords.len() < 2 {
                continue;
            }
            let props = feat.get("properties").and_then(Value::as_object);
            let style = style_for(props);
            let projected: Vec<Point> = coords
                .into_iter()
                .map(|(lon, lat)| project(lon, lat))
                .collect();
            groups.entry(style).or_default().push(projected);
            feature_count += 1;
        }
    }

    if feature_count == 0 {
        return Err("No rail LineString features found in rails GeoJSON.".to_string());
    }

    let mut sorted_groups: Vec<_> = groups.into_iter().collect();
    sorted_groups.sort_by_key(|((rank, _, width_cents), _)| (*rank, *width_cents));

    let mut rail_layers = Vec::with_capacity(sorted_groups.len());
    for ((_, color, width_cents), lines) in sorted_groups {
        let merged = merge_lines(lines);
        let mut paths = Vec::new();
        for g in merged {
            let s = simplify(&g, rails_tol);
            if s.len() < 2 {
                continue;
            }
            paths.push(format!("M{}", format_points(&s, decimals)));
        }
        if !paths.is_empty() {
            rail_layers.push(RailLayer {
                color: color.to_string(),
                width: f64::from(width_cents) / 100.0,
                paths,
            });
        }
    }

    Ok(MapVectorData {
        width: SVG_WIDTH,
        height,
        min_lon,
        max_lon,
        min_lat,
        max_lat,
        outline_color: OUTLINE_COLOR.to_string(),
        outline_stroke: OUTLINE_STROKE,
        outline_paths,
        rail_layers,
        quality,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simplifies_collinear_points() {
        let pts = vec![
            Point { x: 0.0, y: 0.0 },
            Point { x: 5.0, y: 0.1 },
            Point { x: 10.0, y: 0.0 },
        ];
        let out = simplify(&pts, 0.5);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0], pts[0]);
        assert_eq!(out[1], pts[2]);
    }

    #[test]
    fn merges_connected_segments_including_reversed() {
        let a = vec![Point { x: 0.0, y: 0.0 }, Point { x: 10.0, y: 0.0 }];
        let b = vec![Point { x: 20.0, y: 0.0 }, Point { x: 10.0, y: 0.0 }];
        let merged = merge_lines(vec![a, b]);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].len(), 3);
        assert_eq!(merged[0][0], Point { x: 0.0, y: 0.0 });
        assert_eq!(merged[0][2], Point { x: 20.0, y: 0.0 });
    }
}
