use serde::Serialize;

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
