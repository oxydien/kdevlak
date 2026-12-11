use crate::models::{BoardEntry, StationBoardData, TrackedStop, TrackedTrainDetail};
use chrono::{Local, Utc};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use trainmap_lib::ipws::{self, BoardTrain, SourceClient};

struct IpwsInner {
    client: Option<SourceClient>,
    station_keys: HashMap<String, i64>,
}

impl IpwsInner {
    fn client_mut(&mut self) -> Result<&mut SourceClient, String> {
        if self.client.is_none() {
            println!("[ipws] Connecting default IPWS session...");
            let c = SourceClient::connect_default()
                .map_err(|e| format!("IPWS connect failed: {e}"))?;
            println!("[ipws] Session connected");
            self.client = Some(c);
        }
        Ok(self.client.as_mut().expect("client initialized"))
    }
}

#[derive(Clone)]
pub struct IpwsService {
    inner: Arc<Mutex<IpwsInner>>,
}

impl IpwsService {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(IpwsInner {
                client: None,
                station_keys: HashMap::new(),
            })),
        }
    }

    pub async fn fetch_train_detail(
        &self,
        train_id: String,
        train_type: String,
        train_number: String,
    ) -> TrackedTrainDetail {
        let inner = Arc::clone(&self.inner);
        let id_clone = train_id.clone();

        let res = tokio::task::spawn_blocking(move || {
            let mut guard = inner.lock().map_err(|_| "IPWS mutex poisoned".to_string())?;
            let client = guard.client_mut()?;
            let today = Local::now().date_naive();

            let mask = if train_type.trim().is_empty() {
                train_number.trim().to_string()
            } else {
                format!("{} {}", train_type.trim(), train_number.trim())
            };
            println!("[ipws] Train lookup: mask='{mask}' id='{id_clone}'");

            let hits = client
                .search(&mask, today)
                .map_err(|e| format!("IPWS search failed: {e}"))?;

            let comb = hits
                .combination
                .as_deref()
                .ok_or_else(|| "Missing combination ID from IPWS search".to_string())?;

            let matched = hits
                .trains
                .iter()
                .find(|t| {
                    t.category
                        .as_deref()
                        .is_some_and(|c| c.eq_ignore_ascii_case(train_type.trim()))
                        && t.number
                        .as_deref()
                        .is_some_and(|n| n.trim() == train_number.trim())
                })
                .or_else(|| hits.trains.first())
                .ok_or_else(|| format!("Train '{mask}' not found in IPWS"))?;

            let detail = client
                .detail(comb, matched)
                .map_err(|e| format!("IPWS detail failed: {e}"))?;

            let stops: Vec<TrackedStop> = detail
                .stops
                .iter()
                .map(|s| TrackedStop {
                    key: s.key,
                    name: s.name.clone().unwrap_or_default(),
                    arrival_ms: s
                        .arrival
                        .as_deref()
                        .and_then(ipws::service_timestamp)
                        .map(|dt| dt.timestamp_millis()),
                    departure_ms: s
                        .departure
                        .as_deref()
                        .and_then(ipws::service_timestamp)
                        .map(|dt| dt.timestamp_millis()),
                    stand: s.stand.clone(),
                })
                .collect();

            let latest_pos = detail.positions.first();

            println!(
                "[ipws] Train detail loaded: id='{}' stops={} delay={:?}",
                id_clone,
                stops.len(),
                latest_pos.and_then(|p| p.delay_minutes)
            );

            Ok::<_, String>(TrackedTrainDetail {
                id: id_clone,
                fetched_at_ms: Utc::now().timestamp_millis(),
                occupancy: detail.occupancy,
                delay_min: latest_pos.and_then(|p| p.delay_minutes),
                delay_message: latest_pos.and_then(|p| p.delay_message.clone()),
                location: latest_pos.and_then(|p| p.location.clone()),
                next_station: latest_pos.and_then(|p| p.next_station.clone()),
                stops,
                remarks: detail.remarks,
                error: None,
            })
        })
            .await;

        match res {
            Ok(Ok(detail)) => detail,
            Ok(Err(err)) => {
                eprintln!("[ipws] Train lookup error for '{}': {err}", train_id);
                TrackedTrainDetail {
                    id: train_id,
                    fetched_at_ms: Utc::now().timestamp_millis(),
                    occupancy: None,
                    delay_min: None,
                    delay_message: None,
                    location: None,
                    next_station: None,
                    stops: Vec::new(),
                    remarks: Vec::new(),
                    error: Some(err),
                }
            },
            Err(join_err) => TrackedTrainDetail {
                id: train_id,
                fetched_at_ms: Utc::now().timestamp_millis(),
                occupancy: None,
                delay_min: None,
                delay_message: None,
                location: None,
                next_station: None,
                stops: Vec::new(),
                remarks: Vec::new(),
                error: Some(format!("Task join error: {join_err}")),
            },
        }
    }

    pub async fn fetch_station_board(&self, sr70: String, name: String) -> StationBoardData {
        let inner = Arc::clone(&self.inner);
        let sr70_clone = sr70.clone();
        let name_clone = name.clone();

        let res = tokio::task::spawn_blocking(move || {
            let mut guard = inner.lock().map_err(|_| "IPWS mutex poisoned".to_string())?;

            let cached_key = guard.station_keys.get(&sr70_clone).copied();
            let station_key = if let Some(k) = cached_key {
                k
            } else {
                println!("[ipws] Station key lookup: name='{}' sr70='{}'", name_clone, sr70_clone);
                let client = guard.client_mut()?;
                let candidates = client
                    .stations(&name_clone)
                    .map_err(|e| format!("IPWS station lookup failed: {e}"))?;
                let matched = candidates
                    .iter()
                    .find(|s| {
                        s.name
                            .as_deref()
                            .is_some_and(|n| n.eq_ignore_ascii_case(name_clone.trim()))
                    })
                    .or_else(|| candidates.first())
                    .ok_or_else(|| format!("Station '{name_clone}' not found in IPWS"))?;
                let key = matched.key;
                println!(
                    "[ipws] Station key resolved: '{}' -> key={} ({:?})",
                    name_clone, key, matched.name
                );
                guard.station_keys.insert(sr70_clone.clone(), key);
                key
            };

            let client = guard.client_mut()?;
            println!(
                "[ipws] Station board lookup: name='{}' sr70='{}' key={}",
                name_clone, sr70_clone, station_key
            );
            let dep_board = client
                .station_board(station_key, true)
                .map_err(|e| format!("IPWS departures failed: {e}"))?;
            let arr_board = client
                .station_board(station_key, false)
                .map_err(|e| format!("IPWS arrivals failed: {e}"))?;

            println!(
                "[ipws] Station board loaded: '{}' -> {} departures, {} arrivals",
                name_clone,
                dep_board.trains.len(),
                arr_board.trains.len()
            );

            Ok::<_, String>(StationBoardData {
                sr70: sr70_clone,
                name: name_clone,
                fetched_at_ms: Utc::now().timestamp_millis(),
                departures: dep_board.trains.iter().map(map_board_train).collect(),
                arrivals: arr_board.trains.iter().map(map_board_train).collect(),
                error: None,
            })
        })
        .await;

        match res {
            Ok(Ok(board)) => board,
            Ok(Err(err)) => {
                eprintln!("[ipws] Station board error for '{}' ({}): {err}", name, sr70);
                StationBoardData {
                    sr70,
                    name,
                    fetched_at_ms: Utc::now().timestamp_millis(),
                    departures: Vec::new(),
                    arrivals: Vec::new(),
                    error: Some(err),
                }
            },
            Err(join_err) => StationBoardData {
                sr70,
                name,
                fetched_at_ms: Utc::now().timestamp_millis(),
                departures: Vec::new(),
                arrivals: Vec::new(),
                error: Some(format!("Task join error: {join_err}")),
            },
        }
    }
}

fn map_board_train(row: &BoardTrain) -> BoardEntry {
    let latest_pos = row.positions.first();
    BoardEntry {
        train_type: row.train.category.clone().unwrap_or_default(),
        train_number: row.train.number.clone().unwrap_or_default(),
        line: row.line.clone(),
        time_ms: row
            .time
            .as_deref()
            .and_then(ipws::service_timestamp)
            .map(|dt| dt.timestamp_millis()),
        destination: row.destination.clone().unwrap_or_default(),
        direction: row.direction.clone(),
        stand: row.stand.clone(),
        track: row.track.clone(),
        carrier: row.carrier.clone(),
        delay_min: latest_pos.and_then(|p| p.delay_minutes),
        delay_message: latest_pos.and_then(|p| p.delay_message.clone()),
    }
}
