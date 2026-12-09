use serde::{Deserialize, Serialize};

/// Normalized train record sent over WebSocket as MessagePack.
#[derive(Debug, Clone, Serialize)]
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

/// Broad WebSocket server-to-client envelope (MessagePack map `{ "type": ..., "data": ... }`).
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "snake_case")]
pub enum WsServerMessage {
    Trains(TrainSnapshot),
    Stations(StationSnapshot),
    MapGeometry(MapVectorData),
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
