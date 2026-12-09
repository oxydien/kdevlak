use crate::config::AppConfig;
use crate::fetcher::TrainFetcher;
use crate::map_geometry::build_map_vector_data;
use crate::models::{MapQuality, WsServerMessage};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::{Notify, RwLock, broadcast};

const STATIONS_CACHE_TTL: Duration = Duration::from_secs(3600);

pub struct TrainHub {
    active_clients: AtomicUsize,
    notify_wake: Notify,
    latest_payload: RwLock<Option<(Vec<u8>, Instant)>>,
    stations_cache: RwLock<Option<(Vec<u8>, Vec<u8>, Instant)>>,
    map_geometry_cache: RwLock<HashMap<MapQuality, Vec<u8>>>,
    tx: broadcast::Sender<Vec<u8>>,
    fetch_interval: Duration,
    map_geojson_path: Option<String>,
    rails_geojson_path: Option<String>,
    fetcher: TrainFetcher,
}

pub struct ClientGuard {
    hub: Arc<TrainHub>,
}

impl Drop for ClientGuard {
    fn drop(&mut self) {
        let prev = self.hub.active_clients.fetch_sub(1, Ordering::SeqCst);
        println!("[hub] Client disconnected (active: {})", prev.saturating_sub(1));
    }
}

impl TrainHub {
    pub fn new(config: AppConfig) -> Arc<Self> {
        let (tx, _) = broadcast::channel(16);
        let fetch_interval = config.fetch_interval;
        let map_geojson_path = config.map_geojson_path.clone();
        let rails_geojson_path = config.rails_geojson_path.clone();
        Arc::new(Self {
            active_clients: AtomicUsize::new(0),
            notify_wake: Notify::new(),
            latest_payload: RwLock::new(None),
            stations_cache: RwLock::new(None),
            map_geometry_cache: RwLock::new(HashMap::new()),
            tx,
            fetch_interval,
            map_geojson_path,
            rails_geojson_path,
            fetcher: TrainFetcher::new(config),
        })
    }

    pub fn client_count(&self) -> usize {
        self.active_clients.load(Ordering::SeqCst)
    }

    pub fn register_client(self: &Arc<Self>) -> (ClientGuard, broadcast::Receiver<Vec<u8>>) {
        let prev = self.active_clients.fetch_add(1, Ordering::SeqCst);
        println!("[hub] Client connected (active: {})", prev + 1);
        if prev == 0 {
            self.notify_wake.notify_one();
        }
        let rx = self.tx.subscribe();
        (ClientGuard { hub: Arc::clone(self) }, rx)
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

        let snapshot = self.fetcher.fetch_stations_snapshot().await;
        let raw_packed = rmp_serde::to_vec(&snapshot)
            .map_err(|e| format!("Failed to encode stations MessagePack: {e}"))?;
        let has_error = snapshot.error.is_some();
        let ws_packed = rmp_serde::to_vec(&WsServerMessage::Stations(snapshot))
            .map_err(|e| format!("Failed to encode stations WS MessagePack: {e}"))?;

        if !has_error {
            *self.stations_cache.write().await =
                Some((raw_packed.clone(), ws_packed.clone(), Instant::now()));
        }

        Ok((raw_packed, ws_packed))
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

            // If we have a recent snapshot (newer than fetch_interval), wait the remaining time
            // before fetching again, unless no snapshot exists yet.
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

            let snapshot = self.fetcher.fetch_snapshot().await;
            let count = snapshot.count;
            match rmp_serde::to_vec(&WsServerMessage::Trains(snapshot)) {
                Ok(packed) => {
                    println!(
                        "[hub] Pushed {} trains ({} bytes msgpack) to {} client(s)",
                        count,
                        packed.len(),
                        self.client_count()
                    );
                    *self.latest_payload.write().await = Some((packed.clone(), Instant::now()));
                    let _ = self.tx.send(packed);
                }
                Err(err) => {
                    eprintln!("[hub] Failed to encode MessagePack snapshot: {err}");
                }
            }

            tokio::time::sleep(self.fetch_interval).await;
        }
    }
}
