use crate::config::AppConfig;
use crate::decoder::{decode_response, decode_stations_response};
use crate::models::{StationSnapshot, TrainSnapshot};
use chrono::Utc;
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;

pub struct TrainFetcher {
    client: reqwest::Client,
    config: AppConfig,
}

impl TrainFetcher {
    pub fn new(config: AppConfig) -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .expect("Failed to build reqwest client");
        Self { client, config }
    }

    pub async fn fetch_snapshot(&self) -> TrainSnapshot {
        let fetched_at_ms = Utc::now().timestamp_millis();

        match self.fetch_raw_json().await {
            Ok(json) => {
                let cached = json
                    .get("cached")
                    .and_then(|v| v.as_bool())
                    .map(|b| b.to_string())
                    .unwrap_or_else(|| "unknown".to_string());
                let cached_result = json
                    .get("cachedResult")
                    .and_then(|v| v.as_bool())
                    .map(|b| b.to_string())
                    .unwrap_or_else(|| "unknown".to_string());

                match decode_response(json) {
                    Ok((timestamp, trains)) => {
                        println!(
                            "[fetcher] Fetched {} trains (cached: {}, cachedResult: {}, md: {})",
                            trains.len(),
                            cached,
                            cached_result,
                            if timestamp.is_empty() { "-" } else { &timestamp }
                        );
                        TrainSnapshot {
                            timestamp: if timestamp.is_empty() {
                                Utc::now().to_rfc3339()
                            } else {
                                timestamp
                            },
                            fetched_at_ms,
                            count: trains.len(),
                            trains,
                            error: None,
                        }
                    }
                    Err(err) => {
                        eprintln!(
                            "[fetcher] Decode error (cached: {cached}, cachedResult: {cached_result}): {err}"
                        );
                        TrainSnapshot {
                            timestamp: Utc::now().to_rfc3339(),
                            fetched_at_ms,
                            count: 0,
                            trains: Vec::new(),
                            error: Some(format!("Decode error: {err}")),
                        }
                    }
                }
            }
            Err(err) => TrainSnapshot {
                timestamp: Utc::now().to_rfc3339(),
                fetched_at_ms,
                count: 0,
                trains: Vec::new(),
                error: Some(err),
            },
        }
    }

    pub async fn fetch_stations_snapshot(&self) -> StationSnapshot {
        let fetched_at_ms = Utc::now().timestamp_millis();

        match self.fetch_raw_stations_json().await {
            Ok(json) => {
                let cached = json
                    .get("cached")
                    .and_then(|v| v.as_bool())
                    .map(|b| b.to_string())
                    .unwrap_or_else(|| "unknown".to_string());
                let cached_result = json
                    .get("cachedResult")
                    .and_then(|v| v.as_bool())
                    .map(|b| b.to_string())
                    .unwrap_or_else(|| "unknown".to_string());

                match decode_stations_response(json) {
                    Ok(stations) => {
                        println!(
                            "[fetcher] Fetched {} stations (cached: {}, cachedResult: {})",
                            stations.len(),
                            cached,
                            cached_result
                        );
                        StationSnapshot {
                            fetched_at_ms,
                            count: stations.len(),
                            stations,
                            error: None,
                        }
                    }
                    Err(err) => {
                        eprintln!(
                            "[fetcher] Stations decode error (cached: {cached}, cachedResult: {cached_result}): {err}"
                        );
                        StationSnapshot {
                            fetched_at_ms,
                            count: 0,
                            stations: Vec::new(),
                            error: Some(format!("Decode error: {err}")),
                        }
                    }
                }
            }
            Err(err) => StationSnapshot {
                fetched_at_ms,
                count: 0,
                stations: Vec::new(),
                error: Some(err),
            },
        }
    }

    async fn post_module_action(
        &self,
        base_url: &str,
        module: &str,
        action: &str,
    ) -> Result<Value, String> {
        let encoded_module = module.replace('\\', "%5C");
        let url = format!("{base_url}/serverside/request2.php?module={encoded_module}&&action={action}");
        let mut form = HashMap::new();
        form.insert("module", module);
        form.insert("action", action);

        let resp = self
            .client
            .post(&url)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("HTTP request failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Upstream returned HTTP {}", resp.status()));
        }

        resp.json::<Value>()
            .await
            .map_err(|e| format!("Invalid JSON from upstream: {e}"))
    }

    async fn fetch_raw_json(&self) -> Result<Value, String> {
        if let Some(base_url) = &self.config.base_url {
            return self
                .post_module_action(base_url, "Layers\\OsVlaky", "load2")
                .await;
        }

        if let Some(path) = &self.config.fallback_file {
            let content = tokio::fs::read_to_string(path)
                .await
                .map_err(|e| format!("Failed to read fallback file '{path}': {e}"))?;
            return serde_json::from_str::<Value>(&content)
                .map_err(|e| format!("Invalid JSON in fallback file '{path}': {e}"));
        }

        Err("Neither BASE_URL nor TRAINS_FALLBACK_FILE is configured".to_string())
    }

    async fn fetch_raw_stations_json(&self) -> Result<Value, String> {
        if let Some(base_url) = &self.config.base_url {
            return self
                .post_module_action(base_url, "Layers\\ZeleznicniStanice", "load")
                .await;
        }

        if let Some(path) = &self.config.stations_fallback_file {
            let content = tokio::fs::read_to_string(path)
                .await
                .map_err(|e| format!("Failed to read stations fallback file '{path}': {e}"))?;
            return serde_json::from_str::<Value>(&content)
                .map_err(|e| format!("Invalid JSON in stations fallback file '{path}': {e}"));
        }

        Err("Neither BASE_URL nor STATIONS_FALLBACK_FILE is configured".to_string())
    }
}
