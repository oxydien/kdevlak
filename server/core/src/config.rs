use gatherer::GathererConfig;
use std::env;
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub frontend_path: String,
    pub rtz_source_url: Option<String>,
    pub fallback_file: Option<String>,
    pub stations_fallback_file: Option<String>,
    pub train_detail_fallback_file: Option<String>,
    pub map_geojson_path: Option<String>,
    pub rails_geojson_path: Option<String>,
    pub fetch_interval: Duration,
}

fn resolve_data_path(env_key: &str, default_rel: &str) -> Option<String> {
    if let Some(val) = env::var(env_key)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
    {
        return Some(val);
    }
    let candidates = [default_rel.to_string(), format!("../{default_rel}")];
    candidates.into_iter().find(|p| Path::new(p).is_file())
}

impl AppConfig {
    pub fn from_env() -> Self {
        let frontend_path = env::var("FRONTEND_PATH")
            .ok()
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| String::from("../client/dist/client"));

        let rtz_source_url = env::var("RTZ_SOURCE_URL")
            .ok()
            .or_else(|| env::var("BASE_URL").ok())
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty());

        let fallback_file = env::var("TRAINS_FALLBACK_FILE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let stations_fallback_file = env::var("STATIONS_FALLBACK_FILE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let train_detail_fallback_file = env::var("TRAIN_DETAIL_FALLBACK_FILE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let fetch_interval_secs = env::var("FETCH_INTERVAL_SECS")
            .ok()
            .and_then(|s| s.parse::<u64>().ok())
            .filter(|&n| n >= 1)
            .unwrap_or(15);

        let map_geojson_path = resolve_data_path("MAP_GEOJSON_PATH", "utils/data/czech-map.geojson");
        let rails_geojson_path =
            resolve_data_path("RAILS_GEOJSON_PATH", "utils/data/czech-tracks.geojson");

        Self {
            frontend_path,
            rtz_source_url,
            fallback_file,
            stations_fallback_file,
            train_detail_fallback_file,
            map_geojson_path,
            rails_geojson_path,
            fetch_interval: Duration::from_secs(fetch_interval_secs),
        }
    }

    pub fn to_gatherer_config(&self) -> GathererConfig {
        GathererConfig {
            rtz_source_url: self.rtz_source_url.clone(),
            trains_fallback_file: self.fallback_file.clone(),
            stations_fallback_file: self.stations_fallback_file.clone(),
            train_detail_fallback_file: self.train_detail_fallback_file.clone(),
        }
    }
}
