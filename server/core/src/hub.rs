use crate::config::AppConfig;
use crate::map_geometry::build_map_vector_data;
use crate::models::{
    MapQuality, StationBoardData, StationSnapshot, TrackedTrainDetail, Train, TrainDelta,
    TrainPathData, TrainPathSegment, TrainSnapshot, WsServerMessage,
};
use crate::rail_graph::RailGraph;
use gatherer::TrainGatherer;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::{Notify, RwLock, broadcast, mpsc};

const STATIONS_CACHE_TTL: Duration = Duration::from_secs(3600);
const TRACKED_TRAIN_TTL: Duration = Duration::from_secs(15);
const TRACKED_STATION_TTL: Duration = Duration::from_secs(30);
const TRAIN_PATH_TTL: Duration = Duration::from_secs(300);

pub type ClientId = u64;

struct TrackedTrainEntry {
    subscribers: HashSet<ClientId>,
    train_type: String,
    train_number: String,
    latest: Option<(Vec<u8>, Instant)>,
}

struct TrackedStationEntry {
    subscribers: HashSet<ClientId>,
    name: String,
    latest: Option<(Vec<u8>, Instant)>,
}

pub struct TrainHub {
    next_client_id: AtomicU64,
    active_clients: AtomicUsize,
    clients: RwLock<HashMap<ClientId, mpsc::Sender<Vec<u8>>>>,
    notify_wake: Notify,
    tracking_wake: Notify,
    latest_payload: RwLock<Option<(Vec<u8>, Instant)>>,
    previous_trains: RwLock<HashMap<String, Train>>,
    stations_cache: RwLock<Option<(Vec<u8>, Vec<u8>, Instant)>>,
    stations_coords: RwLock<HashMap<String, (f64, f64)>>,
    map_geometry_cache: RwLock<HashMap<MapQuality, Vec<u8>>>,
    rail_graph: RwLock<Option<Arc<RailGraph>>>,
    train_paths_cache: RwLock<HashMap<String, (Vec<u8>, Instant)>>,
    tracked_detail_cache: RwLock<HashMap<String, (TrackedTrainDetail, Instant)>>,
    tracked_trains: RwLock<HashMap<String, TrackedTrainEntry>>,
    tracked_stations: RwLock<HashMap<String, TrackedStationEntry>>,
    tx: broadcast::Sender<Vec<u8>>,
    fetch_interval: Duration,
    map_geojson_path: Option<String>,
    rails_geojson_path: Option<String>,
    gatherer: TrainGatherer,
}

pub struct ClientGuard {
    client_id: ClientId,
    hub: Arc<TrainHub>,
}

impl Drop for ClientGuard {
    fn drop(&mut self) {
        let prev = self.hub.active_clients.fetch_sub(1, Ordering::SeqCst);
        let hub = Arc::clone(&self.hub);
        let client_id = self.client_id;
        tokio::spawn(async move {
            hub.unregister_client(client_id).await;
        });
        println!(
            "[hub] Client {} disconnected (active: {})",
            self.client_id,
            prev.saturating_sub(1)
        );
    }
}

impl TrainHub {
    pub fn new(config: AppConfig) -> Arc<Self> {
        let (tx, _) = broadcast::channel(16);
        let fetch_interval = config.fetch_interval;
        let map_geojson_path = config.map_geojson_path.clone();
        let rails_geojson_path = config.rails_geojson_path.clone();
        let gatherer_cfg = config.to_gatherer_config();
        Arc::new(Self {
            next_client_id: AtomicU64::new(1),
            active_clients: AtomicUsize::new(0),
            clients: RwLock::new(HashMap::new()),
            notify_wake: Notify::new(),
            tracking_wake: Notify::new(),
            latest_payload: RwLock::new(None),
            previous_trains: RwLock::new(HashMap::new()),
            stations_cache: RwLock::new(None),
            stations_coords: RwLock::new(HashMap::new()),
            map_geometry_cache: RwLock::new(HashMap::new()),
            rail_graph: RwLock::new(None),
            train_paths_cache: RwLock::new(HashMap::new()),
            tracked_detail_cache: RwLock::new(HashMap::new()),
            tracked_trains: RwLock::new(HashMap::new()),
            tracked_stations: RwLock::new(HashMap::new()),
            tx,
            fetch_interval,
            map_geojson_path,
            rails_geojson_path,
            gatherer: TrainGatherer::new(gatherer_cfg),
        })
    }

    pub fn client_count(&self) -> usize {
        self.active_clients.load(Ordering::SeqCst)
    }

    pub async fn register_client(
        self: &Arc<Self>,
    ) -> (
        ClientId,
        ClientGuard,
        broadcast::Receiver<Vec<u8>>,
        mpsc::Receiver<Vec<u8>>,
    ) {
        let client_id = self.next_client_id.fetch_add(1, Ordering::SeqCst);
        let (targeted_tx, targeted_rx) = mpsc::channel(32);
        self.clients.write().await.insert(client_id, targeted_tx);

        let prev = self.active_clients.fetch_add(1, Ordering::SeqCst);
        println!("[hub] Client {client_id} connected (active: {})", prev + 1);
        if prev == 0 {
            self.notify_wake.notify_one();
        }
        let rx = self.tx.subscribe();
        (
            client_id,
            ClientGuard {
                client_id,
                hub: Arc::clone(self),
            },
            rx,
            targeted_rx,
        )
    }

    async fn unregister_client(&self, client_id: ClientId) {
        self.clients.write().await.remove(&client_id);

        {
            let mut tt = self.tracked_trains.write().await;
            tt.retain(|_, entry| {
                entry.subscribers.remove(&client_id);
                !entry.subscribers.is_empty()
            });
        }

        {
            let mut ts = self.tracked_stations.write().await;
            ts.retain(|_, entry| {
                entry.subscribers.remove(&client_id);
                !entry.subscribers.is_empty()
            });
        }
    }

    pub async fn subscribe_train(
        &self,
        client_id: ClientId,
        train_id: String,
        train_type: String,
        train_number: String,
    ) {
        let cached = {
            let mut tt = self.tracked_trains.write().await;
            let entry = tt.entry(train_id.clone()).or_insert_with(|| TrackedTrainEntry {
                subscribers: HashSet::new(),
                train_type,
                train_number,
                latest: None,
            });
            entry.subscribers.insert(client_id);
            entry
                .latest
                .as_ref()
                .filter(|(_, t)| t.elapsed() < TRACKED_TRAIN_TTL)
                .map(|(b, _)| b.clone())
        };

        if let Some(bytes) = cached {
            if let Some(tx) = self.clients.read().await.get(&client_id) {
                let _ = tx.try_send(bytes);
            }
        } else {
            self.tracking_wake.notify_one();
        }
    }

    pub async fn unsubscribe_train(&self, client_id: ClientId, train_id: &str) {
        let mut tt = self.tracked_trains.write().await;
        if let Some(entry) = tt.get_mut(train_id) {
            entry.subscribers.remove(&client_id);
            if entry.subscribers.is_empty() {
                tt.remove(train_id);
            }
        }
    }

    pub async fn subscribe_station(&self, client_id: ClientId, sr70: String, name: String) {
        let cached = {
            let mut ts = self.tracked_stations.write().await;
            let entry = ts.entry(sr70.clone()).or_insert_with(|| TrackedStationEntry {
                subscribers: HashSet::new(),
                name,
                latest: None,
            });
            entry.subscribers.insert(client_id);
            entry
                .latest
                .as_ref()
                .filter(|(_, t)| t.elapsed() < TRACKED_STATION_TTL)
                .map(|(b, _)| b.clone())
        };

        if let Some(bytes) = cached {
            if let Some(tx) = self.clients.read().await.get(&client_id) {
                let _ = tx.try_send(bytes);
            }
        } else {
            self.tracking_wake.notify_one();
        }
    }

    pub async fn unsubscribe_station(&self, client_id: ClientId, sr70: &str) {
        let mut ts = self.tracked_stations.write().await;
        if let Some(entry) = ts.get_mut(sr70) {
            entry.subscribers.remove(&client_id);
            if entry.subscribers.is_empty() {
                ts.remove(sr70);
            }
        }
    }

    pub async fn latest_bytes(&self) -> Option<Vec<u8>> {
        self.latest_payload
            .read()
            .await
            .as_ref()
            .map(|(bytes, _)| bytes.clone())
    }

    async fn fetch_and_cache_stations(&self) -> Result<(Vec<u8>, Vec<u8>), String> {
        {
            let guard = self.stations_cache.read().await;
            if let Some((raw_bytes, ws_bytes, fetched_at)) = guard.as_ref()
                && fetched_at.elapsed() < STATIONS_CACHE_TTL
            {
                return Ok((raw_bytes.clone(), ws_bytes.clone()));
            }
        }

        let snapshot = StationSnapshot::from(self.gatherer.fetch_stations().await);
        let raw_packed = rmp_serde::to_vec(&snapshot)
            .map_err(|e| format!("Failed to encode stations MessagePack: {e}"))?;
        let has_error = snapshot.error.is_some();
        let coords_map: HashMap<String, (f64, f64)> = snapshot
            .stations
            .iter()
            .map(|s| (s.name.trim().to_lowercase(), (s.lat, s.lon)))
            .collect();
        let ws_packed = rmp_serde::to_vec(&WsServerMessage::Stations(snapshot))
            .map_err(|e| format!("Failed to encode stations WS MessagePack: {e}"))?;

        if !has_error {
            *self.stations_coords.write().await = coords_map;
            *self.stations_cache.write().await =
                Some((raw_packed.clone(), ws_packed.clone(), Instant::now()));
        }

        Ok((raw_packed, ws_packed))
    }

    async fn get_or_fetch_train_detail(
        &self,
        train_id: &str,
        train_type: &str,
        train_number: &str,
    ) -> TrackedTrainDetail {
        {
            let guard = self.tracked_detail_cache.read().await;
            if let Some((detail, fetched_at)) = guard.get(train_id)
                && fetched_at.elapsed() < TRACKED_TRAIN_TTL
                && detail.error.is_none()
            {
                return detail.clone();
            }
        }

        let detail = TrackedTrainDetail::from(
            self.gatherer
                .fetch_train_detail(train_id, train_type, train_number)
                .await,
        );

        if detail.error.is_none() {
            self.tracked_detail_cache
                .write()
                .await
                .insert(train_id.to_string(), (detail.clone(), Instant::now()));
        }
        detail
    }

    async fn get_rail_graph(&self) -> Option<Arc<RailGraph>> {
        {
            let guard = self.rail_graph.read().await;
            if let Some(g) = guard.as_ref() {
                return Some(Arc::clone(g));
            }
        }

        let rails_path = self.rails_geojson_path.clone()?;
        let built = tokio::task::spawn_blocking(move || {
            RailGraph::from_geojson_file(Path::new(&rails_path))
        })
        .await
        .ok()?
        .ok()?;

        let arc = Arc::new(built);
        *self.rail_graph.write().await = Some(Arc::clone(&arc));
        Some(arc)
    }

    /// Computes (or returns cached) segmented railway path for a train using TrainMapLib stops
    /// and the server's rail network graph.
    pub async fn get_train_path_ws_bytes(
        &self,
        train_id: String,
        train_type: String,
        train_number: String,
    ) -> Result<Vec<u8>, String> {
        {
            let guard = self.train_paths_cache.read().await;
            if let Some((bytes, computed_at)) = guard.get(&train_id)
                && computed_at.elapsed() < TRAIN_PATH_TTL
            {
                return Ok(bytes.clone());
            }
        }

        if self.stations_coords.read().await.is_empty() {
            let _ = self.fetch_and_cache_stations().await;
        }

        let detail = self
            .get_or_fetch_train_detail(&train_id, &train_type, &train_number)
            .await;

        let segments = if !detail.route_coords.is_empty() {
            detail
                .route_coords
                .iter()
                .filter(|line| line.len() >= 2)
                .map(|line| TrainPathSegment {
                    from_station: String::new(),
                    to_station: String::new(),
                    coords: line.clone(),
                })
                .collect()
        } else {
            let coords_map = self.stations_coords.read().await;
            let mut resolved_stops: Vec<(String, f64, f64)> = Vec::new();
            for stop in &detail.stops {
                let norm = stop.name.trim().to_lowercase();
                if let Some(&(lat, lon)) = coords_map.get(&norm) {
                    resolved_stops.push((stop.name.clone(), lat, lon));
                }
            }
            drop(coords_map);

            if resolved_stops.len() >= 2 {
                if let Some(graph) = self.get_rail_graph().await {
                    tokio::task::spawn_blocking(move || graph.route_stops(&resolved_stops))
                        .await
                        .map_err(|e| format!("Rail routing task panicked: {e}"))?
                } else {
                    resolved_stops
                        .windows(2)
                        .map(|pair| TrainPathSegment {
                            from_station: pair[0].0.clone(),
                            to_station: pair[1].0.clone(),
                            coords: vec![[pair[0].1, pair[0].2], [pair[1].1, pair[1].2]],
                        })
                        .collect()
                }
            } else {
                Vec::new()
            }
        };

        let has_error = detail.error.is_some();
        let path_data = TrainPathData {
            id: train_id.clone(),
            segments,
            error: detail.error,
        };
        let ws_packed = rmp_serde::to_vec(&WsServerMessage::TrainPath(path_data))
            .map_err(|e| format!("Failed to encode train path WS MessagePack: {e}"))?;

        if !has_error {
            self.train_paths_cache
                .write()
                .await
                .insert(train_id, (ws_packed.clone(), Instant::now()));
        }

        Ok(ws_packed)
    }

    /// Returns cached station MessagePack bytes (refreshed at most once per hour).
    pub async fn get_stations_bytes(&self) -> Result<Vec<u8>, String> {
        self.fetch_and_cache_stations().await.map(|(raw, _)| raw)
    }

    /// Returns cached station `WsServerMessage::Stations` MessagePack bytes.
    pub async fn get_stations_ws_bytes(&self) -> Result<Vec<u8>, String> {
        self.fetch_and_cache_stations().await.map(|(_, ws)| ws)
    }

    /// Returns cached `WsServerMessage::MapGeometry` MessagePack bytes built from GeoJSON for `quality`.
    pub async fn get_map_geometry_ws_bytes(&self, quality: MapQuality) -> Result<Vec<u8>, String> {
        {
            let guard = self.map_geometry_cache.read().await;
            if let Some(bytes) = guard.get(&quality) {
                return Ok(bytes.clone());
            }
        }

        let country_path = self
            .map_geojson_path
            .clone()
            .ok_or_else(|| "Country GeoJSON path not configured".to_string())?;
        let rails_path = self
            .rails_geojson_path
            .clone()
            .ok_or_else(|| "Rails GeoJSON path not configured".to_string())?;

        let data = tokio::task::spawn_blocking(move || {
            build_map_vector_data(Path::new(&country_path), Path::new(&rails_path), quality)
        })
        .await
        .map_err(|e| format!("Map geometry task panicked: {e}"))??;

        let ws_packed = rmp_serde::to_vec(&WsServerMessage::MapGeometry(data))
            .map_err(|e| format!("Failed to encode map geometry WS MessagePack: {e}"))?;

        self.map_geometry_cache
            .write()
            .await
            .insert(quality, ws_packed.clone());
        Ok(ws_packed)
    }

    pub async fn run_fetch_loop(self: Arc<Self>) {
        loop {
            if self.client_count() == 0 {
                self.notify_wake.notified().await;
                continue;
            }

            let wait_before_fetch = {
                let guard = self.latest_payload.read().await;
                guard.as_ref().and_then(|(_, fetched_at)| {
                    let elapsed = fetched_at.elapsed();
                    if elapsed < self.fetch_interval {
                        Some(self.fetch_interval - elapsed)
                    } else {
                        None
                    }
                })
            };

            if let Some(delay) = wait_before_fetch {
                tokio::time::sleep(delay).await;
                if self.client_count() == 0 {
                    continue;
                }
            }

            let snapshot = TrainSnapshot::from(self.gatherer.fetch_trains().await);
            let count = snapshot.count;

            let (delta_msg, changed_count, removed_count) = {
                let mut prev_map = self.previous_trains.write().await;
                let had_prev = !prev_map.is_empty();

                let mut new_map = HashMap::with_capacity(snapshot.trains.len());
                let mut upserted = Vec::new();
                for t in &snapshot.trains {
                    let changed = prev_map.get(&t.id).is_none_or(|old| old != t);
                    if changed {
                        upserted.push(t.clone());
                    }
                    new_map.insert(t.id.clone(), t.clone());
                }

                let removed_ids: Vec<String> = prev_map
                    .keys()
                    .filter(|id| !new_map.contains_key(*id))
                    .cloned()
                    .collect();

                let upserted_len = upserted.len();
                let removed_len = removed_ids.len();

                let msg = if had_prev {
                    Some(WsServerMessage::TrainsDelta(TrainDelta {
                        timestamp: snapshot.timestamp.clone(),
                        fetched_at_ms: snapshot.fetched_at_ms,
                        upserted,
                        removed_ids,
                        error: snapshot.error.clone(),
                    }))
                } else {
                    None
                };

                *prev_map = new_map;
                (msg, upserted_len, removed_len)
            };

            match rmp_serde::to_vec(&WsServerMessage::Trains(snapshot)) {
                Ok(full_packed) => {
                    *self.latest_payload.write().await = Some((full_packed.clone(), Instant::now()));

                    let broadcast_bytes = match delta_msg {
                        Some(delta) => rmp_serde::to_vec(&delta).unwrap_or(full_packed),
                        None => full_packed,
                    };

                    println!(
                        "[hub] Pushed delta (+{} / -{} of {} trains, {} bytes) to {} client(s)",
                        changed_count,
                        removed_count,
                        count,
                        broadcast_bytes.len(),
                        self.client_count()
                    );
                    let _ = self.tx.send(broadcast_bytes);
                }
                Err(err) => {
                    eprintln!("[hub] Failed to encode MessagePack snapshot: {err}");
                }
            }

            tokio::time::sleep(self.fetch_interval).await;
        }
    }

    /// Periodically refreshes tracked trains & stations via TrainMapLib (once per unique object).
    pub async fn run_tracking_loop(self: Arc<Self>) {
        loop {
            let trains_to_fetch: Vec<(String, String, String)> = {
                let tt = self.tracked_trains.read().await;
                tt.iter()
                    .filter(|(_, e)| {
                        !e.subscribers.is_empty()
                            && e.latest
                                .as_ref()
                                .is_none_or(|(_, t)| t.elapsed() >= TRACKED_TRAIN_TTL)
                    })
                    .map(|(id, e)| (id.clone(), e.train_type.clone(), e.train_number.clone()))
                    .collect()
            };

            for (train_id, train_type, train_number) in trains_to_fetch {
                let detail = self
                    .get_or_fetch_train_detail(&train_id, &train_type, &train_number)
                    .await;
                if let Ok(packed) = rmp_serde::to_vec(&WsServerMessage::TrackedTrain(detail)) {
                    let subs: Vec<ClientId> = {
                        let mut tt = self.tracked_trains.write().await;
                        if let Some(entry) = tt.get_mut(&train_id) {
                            entry.latest = Some((packed.clone(), Instant::now()));
                            entry.subscribers.iter().copied().collect()
                        } else {
                            Vec::new()
                        }
                    };
                    let clients = self.clients.read().await;
                    for cid in subs {
                        if let Some(tx) = clients.get(&cid) {
                            let _ = tx.try_send(packed.clone());
                        }
                    }
                }
            }

            let stations_to_fetch: Vec<(String, String)> = {
                let ts = self.tracked_stations.read().await;
                ts.iter()
                    .filter(|(_, e)| {
                        !e.subscribers.is_empty()
                            && e.latest
                                .as_ref()
                                .is_none_or(|(_, t)| t.elapsed() >= TRACKED_STATION_TTL)
                    })
                    .map(|(sr70, e)| (sr70.clone(), e.name.clone()))
                    .collect()
            };

            for (sr70, name) in stations_to_fetch {
                let board =
                    StationBoardData::from(self.gatherer.fetch_station_board(&sr70, &name).await);
                if let Ok(packed) = rmp_serde::to_vec(&WsServerMessage::StationBoard(board)) {
                    let subs: Vec<ClientId> = {
                        let mut ts = self.tracked_stations.write().await;
                        if let Some(entry) = ts.get_mut(&sr70) {
                            entry.latest = Some((packed.clone(), Instant::now()));
                            entry.subscribers.iter().copied().collect()
                        } else {
                            Vec::new()
                        }
                    };
                    let clients = self.clients.read().await;
                    for cid in subs {
                        if let Some(tx) = clients.get(&cid) {
                            let _ = tx.try_send(packed.clone());
                        }
                    }
                }
            }

            tokio::select! {
                _ = self.tracking_wake.notified() => {}
                _ = tokio::time::sleep(Duration::from_secs(5)) => {}
            }
        }
    }
}
