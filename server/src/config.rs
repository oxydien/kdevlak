use std::env;
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub frontend_path: String,
    pub base_url: Option<String>,
    pub fallback_file: Option<String>,
    pub stations_fallback_file: Option<String>,
    pub fetch_interval: Duration,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let frontend_path = env::var("FRONTEND_PATH")
            .ok()
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty()).unwrap_or(String::from("../client/dist/client"));

        let base_url = env::var("BASE_URL")
            .ok()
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

        let fetch_interval_secs = env::var("FETCH_INTERVAL_SECS")
            .ok()
            .and_then(|s| s.parse::<u64>().ok())
            .filter(|&n| n >= 1)
            .unwrap_or(30);

        Self {
            frontend_path,
            base_url,
            fallback_file,
            stations_fallback_file,
            fetch_interval: Duration::from_secs(fetch_interval_secs),
        }
    }
}
