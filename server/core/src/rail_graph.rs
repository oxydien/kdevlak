use crate::models::TrainPathSegment;
use serde_json::Value;
use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap};
use std::fs;
use std::path::Path;

const GRID_STEP: f64 = 0.02; // ~2.2 km lat, ~1.4 km lon in CZ
const MAX_STATION_SNAP_M: f64 = 5_000.0;
const MIN_WEIGHT_FACTOR: f64 = 0.85;

#[derive(Clone, Copy)]
struct EdgeRef {
    to: usize,
    edge_idx: usize,
    reversed: bool,
    cost: f64,
}

struct RailEdge {
    /// Stored as `[lat, lon]` pairs.
    coords: Vec<[f64; 2]>,
}

pub struct RailGraph {
    nodes: Vec<[f64; 2]>, // [lat, lon]
    adj: Vec<Vec<EdgeRef>>,
    edges: Vec<RailEdge>,
    grid: HashMap<(i32, i32), Vec<usize>>,
}

#[derive(Clone, Copy)]
struct HeapState {
    f_score: f64,
    g_score: f64,
    node: usize,
}

impl PartialEq for HeapState {
    fn eq(&self, other: &Self) -> bool {
        self.f_score == other.f_score && self.node == other.node
    }
}
impl Eq for HeapState {}

impl Ord for HeapState {
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .f_score
            .partial_cmp(&self.f_score)
            .unwrap_or(Ordering::Equal)
            .then_with(|| self.node.cmp(&other.node))
    }
}

impl PartialOrd for HeapState {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

pub fn haversine_m(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    const R: f64 = 6_371_000.0;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lon = (lon2 - lon1).to_radians();
    let a = (d_lat * 0.5).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lon * 0.5).sin().powi(2);
    2.0 * R * a.sqrt().asin()
}

fn quantize_coord(lat: f64, lon: f64) -> (i64, i64) {
    ((lat * 100_000.0).round() as i64, (lon * 100_000.0).round() as i64)
}

fn grid_cell(lat: f64, lon: f64) -> (i32, i32) {
    (
        (lat / GRID_STEP).floor() as i32,
        (lon / GRID_STEP).floor() as i32,
    )
}

fn edge_weight_factor(props: Option<&serde_json::Map<String, Value>>) -> f64 {
    let Some(p) = props else {
        return 1.0;
    };
    let passenger_lines = p
        .get("passenger_lines")
        .and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
        })
        .unwrap_or(0);
    if passenger_lines >= 2 {
        MIN_WEIGHT_FACTOR
    } else if passenger_lines == 1 {
        0.92
    } else {
        1.0
    }
}

impl RailGraph {
    pub fn from_geojson_file(path: &Path) -> Result<Self, String> {
        let raw = fs::read_to_string(path)
            .map_err(|e| format!("Failed to read rails GeoJSON {}: {e}", path.display()))?;
        let val: Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Failed to parse rails GeoJSON: {e}"))?;
        Self::from_geojson_value(&val)
    }

    pub fn from_geojson_value(rails: &Value) -> Result<Self, String> {
        let features = rails
            .get("features")
            .and_then(Value::as_array)
            .ok_or_else(|| "Missing `features` array in rails GeoJSON".to_string())?;

        let mut node_map: HashMap<(i64, i64), usize> = HashMap::new();
        let mut nodes: Vec<[f64; 2]> = Vec::new();
        let mut edges: Vec<RailEdge> = Vec::new();
        let mut edge_links: Vec<(usize, usize, usize, f64)> = Vec::new();
        let mut grid: HashMap<(i32, i32), Vec<usize>> = HashMap::new();

        let mut get_or_insert_node = |lat: f64, lon: f64| -> usize {
            let key = quantize_coord(lat, lon);
            if let Some(&idx) = node_map.get(&key) {
                return idx;
            }
            let idx = nodes.len();
            nodes.push([lat, lon]);
            node_map.insert(key, idx);
            grid.entry(grid_cell(lat, lon)).or_default().push(idx);
            idx
        };

        for feat in features {
            let Some(geom) = feat.get("geometry") else {
                continue;
            };
            if geom.get("type").and_then(Value::as_str) != Some("LineString") {
                continue;
            }
            let Some(raw_coords) = geom.get("coordinates").and_then(Value::as_array) else {
                continue;
            };

            let mut coords: Vec<[f64; 2]> = Vec::with_capacity(raw_coords.len());
            for c in raw_coords {
                let Some(pair) = c.as_array() else { continue };
                let (Some(lon), Some(lat)) = (
                    pair.first().and_then(Value::as_f64),
                    pair.get(1).and_then(Value::as_f64),
                ) else {
                    continue;
                };
                coords.push([lat, lon]);
            }

            if coords.len() < 2 {
                continue;
            }

            let mut length_m = 0.0;
            for w in coords.windows(2) {
                length_m += haversine_m(w[0][0], w[0][1], w[1][0], w[1][1]);
            }
            if length_m <= 0.0 {
                continue;
            }

            let props = feat.get("properties").and_then(Value::as_object);
            let cost = length_m * edge_weight_factor(props);

            let start = coords[0];
            let end = coords[coords.len() - 1];
            let u = get_or_insert_node(start[0], start[1]);
            let v = get_or_insert_node(end[0], end[1]);
            if u == v {
                continue;
            }

            let edge_idx = edges.len();
            edges.push(RailEdge { coords });
            edge_links.push((u, v, edge_idx, cost));
        }

        let mut adj: Vec<Vec<EdgeRef>> = vec![Vec::new(); nodes.len()];
        for (u, v, edge_idx, cost) in edge_links {
            adj[u].push(EdgeRef {
                to: v,
                edge_idx,
                reversed: false,
                cost,
            });
            adj[v].push(EdgeRef {
                to: u,
                edge_idx,
                reversed: true,
                cost,
            });
        }

        println!(
            "[rail_graph] Built rail graph: {} nodes, {} edges",
            nodes.len(),
            edges.len()
        );

        Ok(Self {
            nodes,
            adj,
            edges,
            grid,
        })
    }

    fn nearest_node(&self, lat: f64, lon: f64) -> Option<usize> {
        let (cx, cy) = grid_cell(lat, lon);
        let mut best: Option<(usize, f64)> = None;

        // Search expanding rings up to ~3 cells (~6 km)
        for radius in 0_i32..=3 {
            for dx in -radius..=radius {
                for dy in -radius..=radius {
                    if radius > 0 && dx.abs() < radius && dy.abs() < radius {
                        continue;
                    }
                    if let Some(bucket) = self.grid.get(&(cx + dx, cy + dy)) {
                        for &node_idx in bucket {
                            let [n_lat, n_lon] = self.nodes[node_idx];
                            let d = haversine_m(lat, lon, n_lat, n_lon);
                            if d <= MAX_STATION_SNAP_M
                                && best.is_none_or(|(_, bd)| d < bd)
                            {
                                best = Some((node_idx, d));
                            }
                        }
                    }
                }
            }
            if best.is_some() {
                break;
            }
        }

        best.map(|(idx, _)| idx)
    }

    fn shortest_path_coords(
        &self,
        from_lat: f64,
        from_lon: f64,
        to_lat: f64,
        to_lon: f64,
    ) -> Option<Vec<[f64; 2]>> {
        let start = self.nearest_node(from_lat, from_lon)?;
        let goal = self.nearest_node(to_lat, to_lon)?;
        if start == goal {
            return Some(vec![[from_lat, from_lon], [to_lat, to_lon]]);
        }

        let direct_m = haversine_m(from_lat, from_lon, to_lat, to_lon);
        let max_cost = (direct_m * 3.0).max(15_000.0);
        let [goal_lat, goal_lon] = self.nodes[goal];

        let mut g_scores: HashMap<usize, f64> = HashMap::new();
        let mut came_from: HashMap<usize, (usize, usize, bool)> = HashMap::new();
        let mut heap = BinaryHeap::new();

        g_scores.insert(start, 0.0);
        heap.push(HeapState {
            f_score: haversine_m(
                self.nodes[start][0],
                self.nodes[start][1],
                goal_lat,
                goal_lon,
            ) * MIN_WEIGHT_FACTOR,
            g_score: 0.0,
            node: start,
        });

        let mut found = false;
        while let Some(HeapState { g_score, node, .. }) = heap.pop() {
            if node == goal {
                found = true;
                break;
            }
            if g_score > *g_scores.get(&node).unwrap_or(&f64::INFINITY) {
                continue;
            }
            if g_score > max_cost {
                continue;
            }

            for edge in &self.adj[node] {
                let next_g = g_score + edge.cost;
                if next_g > max_cost {
                    continue;
                }
                if next_g < *g_scores.get(&edge.to).unwrap_or(&f64::INFINITY) {
                    g_scores.insert(edge.to, next_g);
                    came_from.insert(edge.to, (node, edge.edge_idx, edge.reversed));
                    let [n_lat, n_lon] = self.nodes[edge.to];
                    let h = haversine_m(n_lat, n_lon, goal_lat, goal_lon) * MIN_WEIGHT_FACTOR;
                    heap.push(HeapState {
                        f_score: next_g + h,
                        g_score: next_g,
                        node: edge.to,
                    });
                }
            }
        }

        if !found {
            return None;
        }

        let mut edge_chain: Vec<(usize, bool)> = Vec::new();
        let mut curr = goal;
        while curr != start {
            let &(prev, edge_idx, reversed) = came_from.get(&curr)?;
            edge_chain.push((edge_idx, reversed));
            curr = prev;
        }
        edge_chain.reverse();

        let mut coords: Vec<[f64; 2]> = Vec::new();
        for (edge_idx, reversed) in edge_chain {
            let edge_coords = &self.edges[edge_idx].coords;
            if reversed {
                for &pt in edge_coords.iter().rev() {
                    if coords.last() != Some(&pt) {
                        coords.push(pt);
                    }
                }
            } else {
                for &pt in edge_coords.iter() {
                    if coords.last() != Some(&pt) {
                        coords.push(pt);
                    }
                }
            }
        }

        if coords.len() < 2 {
            None
        } else {
            Some(coords)
        }
    }

    /// Computes track-snapped path segments between consecutive resolved stops.
    pub fn route_stops(&self, stops: &[(String, f64, f64)]) -> Vec<TrainPathSegment> {
        let mut segments = Vec::with_capacity(stops.len().saturating_sub(1));
        for pair in stops.windows(2) {
            let (from_name, from_lat, from_lon) = &pair[0];
            let (to_name, to_lat, to_lon) = &pair[1];

            let coords = self
                .shortest_path_coords(*from_lat, *from_lon, *to_lat, *to_lon)
                .unwrap_or_else(|| vec![[*from_lat, *from_lon], [*to_lat, *to_lon]]);

            segments.push(TrainPathSegment {
                from_station: from_name.clone(),
                to_station: to_name.clone(),
                coords,
            });
        }
        segments
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn routes_across_connected_and_reversed_edges() {
        let geo = json!({
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": { "passenger_lines": 2 },
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[14.40, 50.08], [14.45, 50.085], [14.50, 50.09]]
                    }
                },
                {
                    "type": "Feature",
                    "properties": { "passenger_lines": 1 },
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[14.60, 50.10], [14.55, 50.095], [14.50, 50.09]]
                    }
                }
            ]
        });

        let graph = RailGraph::from_geojson_value(&geo).unwrap();
        let stops = vec![
            ("Start".to_string(), 50.08, 14.40),
            ("End".to_string(), 50.10, 14.60),
        ];
        let segs = graph.route_stops(&stops);
        assert_eq!(segs.len(), 1);
        assert_eq!(segs[0].coords.len(), 5);
        assert_eq!(segs[0].coords[0], [50.08, 14.40]);
        assert_eq!(segs[0].coords[4], [50.10, 14.60]);
    }
}
