use serde::{Deserialize, Serialize};

/// Normalized train record sent over WebSocket as MessagePack.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Train {
    pub id: String,
    pub lat: f64,
    pub lon: f64,
    pub x: f64,
    pub y: f64,
    pub azimuth: Option<f64>,
    pub train_type: String,
    pub train_number: String,
    pub train_name: String,
    pub carrier: String,
    pub carrier_id: String,
    pub origin: String,
    pub destination: String,
    pub confirmed_station: String,
    pub confirmed_sr70: Option<String>,
    pub scheduled_dep: String,
    pub expected_dep: String,
    pub next_station: String,
    pub next_station_note: String,
    pub next_station_sr70: String,
    pub scheduled_arr: String,
    pub expected_arr: String,
    pub delay_min: i32,
    pub delay_text: String,
    /// Flags: 0 = normal train, 1 = NAD (substitute bus service).
    pub flags: i32,
    /// Diversion: 0 = normal route, >0 = diverted/rerouted.
    pub diversion: i32,
}

/// Top-level MessagePack payload pushed to WebSocket clients.
#[derive(Debug, Clone, Serialize)]
pub struct TrainSnapshot {
    pub timestamp: String,
    pub fetched_at_ms: i64,
    pub count: usize,
    pub trains: Vec<Train>,
    pub error: Option<String>,
}

/// Railway station record sent over `/api/stations` as positional MessagePack.
#[derive(Debug, Clone, Serialize)]
pub struct Station {
    pub sr70: String,
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub importance: Option<f64>,
    pub notification: i32,
    pub reconstruction: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct StationSnapshot {
    pub fetched_at_ms: i64,
    pub count: usize,
    pub stations: Vec<Station>,
    pub error: Option<String>,
}

/// Styled rail polyline layer converted from GeoJSON.
#[derive(Debug, Clone, Serialize)]
pub struct RailLayer {
    pub color: String,
    pub width: f64,
    pub paths: Vec<String>,
}

/// Simplification quality tier for vector map geometry.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum MapQuality {
    Low,
    #[default]
    Medium,
    High,
}

/// Simplified vector map geometry (country outline + rail layers) ready for client SVG rendering.
#[derive(Debug, Clone, Serialize)]
pub struct MapVectorData {
    pub width: f64,
    pub height: f64,
    pub min_lon: f64,
    pub max_lon: f64,
    pub min_lat: f64,
    pub max_lat: f64,
    pub outline_color: String,
    pub outline_stroke: f64,
    pub outline_paths: Vec<String>,
    pub rail_layers: Vec<RailLayer>,
    pub quality: MapQuality,
}

/// Incremental train update sent after the initial snapshot.
#[derive(Debug, Clone, Serialize)]
pub struct TrainDelta {
    pub timestamp: String,
    pub fetched_at_ms: i64,
    pub upserted: Vec<Train>,
    pub removed_ids: Vec<String>,
    pub error: Option<String>,
}

/// A stop along a tracked train's route (from TrainMapLib).
#[derive(Debug, Clone, Serialize)]
pub struct TrackedStop {
    pub key: Option<i64>,
    pub name: String,
    pub arrival_ms: Option<i64>,
    pub departure_ms: Option<i64>,
    pub stand: Option<String>,
}

/// Detailed live info for a tracked train (from TrainMapLib).
#[derive(Debug, Clone, Serialize)]
pub struct TrackedTrainDetail {
    pub id: String,
    pub fetched_at_ms: i64,
    pub occupancy: Option<i32>,
    pub delay_min: Option<i32>,
    pub delay_message: Option<String>,
    pub location: Option<String>,
    pub next_station: Option<i32>,
    pub stops: Vec<TrackedStop>,
    pub remarks: Vec<String>,
    pub error: Option<String>,
}

/// A single departure or arrival row on a station board (from TrainMapLib).
#[derive(Debug, Clone, Serialize)]
pub struct BoardEntry {
    pub train_type: String,
    pub train_number: String,
    pub line: Option<String>,
    pub time_ms: Option<i64>,
    pub destination: String,
    pub direction: Vec<String>,
    pub stand: Option<String>,
    pub track: Option<String>,
    pub carrier: Option<String>,
    pub delay_min: Option<i32>,
    pub delay_message: Option<String>,
}

/// Station timetable (departures + arrivals) pushed to clients viewing a station.
#[derive(Debug, Clone, Serialize)]
pub struct StationBoardData {
    pub sr70: String,
    pub name: String,
    pub fetched_at_ms: i64,
    pub departures: Vec<BoardEntry>,
    pub arrivals: Vec<BoardEntry>,
    pub error: Option<String>,
}

/// A single station-to-station track-snapped path segment.
#[derive(Debug, Clone, Serialize)]
pub struct TrainPathSegment {
    pub from_station: String,
    pub to_station: String,
    /// Ordered `[lat, lon]` coordinates along the railway track.
    pub coords: Vec<[f64; 2]>,
}

/// Computed railway path for a selected train, split into station-based segments.
#[derive(Debug, Clone, Serialize)]
pub struct TrainPathData {
    pub id: String,
    pub segments: Vec<TrainPathSegment>,
    pub error: Option<String>,
}

/// Broad WebSocket server-to-client envelope (MessagePack map `{ "type": ..., "data": ... }`).
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "snake_case")]
pub enum WsServerMessage {
    Trains(TrainSnapshot),
    TrainsDelta(TrainDelta),
    Stations(StationSnapshot),
    MapGeometry(MapVectorData),
    TrackedTrain(TrackedTrainDetail),
    StationBoard(StationBoardData),
    TrainPath(TrainPathData),
    Pong {
        id: Option<String>,
    },
    Error {
        request_id: Option<String>,
        message: String,
    },
}

/// Broad WebSocket client-to-server request envelope (MessagePack or JSON).
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WsClientRequest {
    GetTrains {
        #[serde(default)]
        request_id: Option<String>,
    },
    GetStations {
        #[serde(default)]
        request_id: Option<String>,
    },
    GetMapGeometry {
        #[serde(default)]
        request_id: Option<String>,
        #[serde(default)]
        quality: Option<MapQuality>,
    },
    GetTrainPath {
        #[serde(default)]
        request_id: Option<String>,
        id: String,
        train_type: String,
        train_number: String,
    },
    TrackTrain {
        id: String,
        train_type: String,
        train_number: String,
    },
    UntrackTrain {
        id: String,
    },
    OpenStation {
        sr70: String,
        name: String,
    },
    CloseStation {
        sr70: String,
    },
    Ping {
        #[serde(default)]
        id: Option<String>,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_client_requests_json_and_msgpack() {
        let json_req: WsClientRequest =
            serde_json::from_str(r#"{"type":"get_stations","request_id":"r1"}"#).unwrap();
        assert!(matches!(
            json_req,
            WsClientRequest::GetStations {
                request_id: Some(ref id)
            } if id == "r1"
        ));

        let bare_req: WsClientRequest =
            serde_json::from_str(r#"{"type":"get_map_geometry"}"#).unwrap();
        assert!(matches!(
            bare_req,
            WsClientRequest::GetMapGeometry {
                request_id: None,
                quality: None
            }
        ));

        let quality_req: WsClientRequest =
            serde_json::from_str(r#"{"type":"get_map_geometry","quality":"high"}"#).unwrap();
        assert!(matches!(
            quality_req,
            WsClientRequest::GetMapGeometry {
                request_id: None,
                quality: Some(MapQuality::High)
            }
        ));
    }
}
