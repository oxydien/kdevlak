use base64::{engine::general_purpose::STANDARD, Engine as _};
use chrono::{Duration, Local};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::fs;

fn expand_keys(val: Value) -> Value {
    match val {
        Value::Array(items) => Value::Array(items.into_iter().map(expand_keys).collect()),
        Value::Object(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                let mapped_key = match k.as_str() {
                    "p" => "properties".to_string(),
                    "c" => "coordinates".to_string(),
                    "g" => "geometry".to_string(),
                    _ => k,
                };
                out.insert(mapped_key, expand_keys(v));
            }
            Value::Object(out)
        }
        other => other,
    }
}

fn decode_item(encoded: &str) -> Result<Value, String> {
    let cipher_bytes = STANDARD
        .decode(encoded.trim())
        .map_err(|e| format!("Base64 decode error: {e}"))?;

    let today = Local::now().date_naive();
    let yesterday = today - Duration::days(1);
    let salts = [
        today.format("%Y%m%d").to_string(),
        yesterday.format("%Y%m%d").to_string(),
    ];

    for salt in salts {
        let key = salt.as_bytes();
        let plain_bytes: Vec<u8> = cipher_bytes
            .iter()
            .enumerate()
            .map(|(i, &b)| b ^ key[i % key.len()])
            .collect();

        let text = match String::from_utf8(plain_bytes) {
            Ok(s) => s,
            Err(_) => continue,
        };

        if let Ok(parsed) = serde_json::from_str::<Value>(&text) {
            return Ok(expand_keys(parsed));
        }
    }

    Err("Deserializace selhala – nesouhlasí salt.".to_string())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Replace with the base URL from window.config.urls.local (e.g. "https://example.com")
    let base_url = std::env::var("BASE_URL")
        .unwrap_or_else(|_| "https://example.com".to_string());

    let url = format!(
        "{}/serverside/request2.php?module=Layers%5COsVlaky&&action=load2",
        base_url.trim_end_matches('/')
    );

    let mut form = HashMap::new();
    form.insert("module", "Layers\\OsVlaky");
    form.insert("action", "load2");

    println!("Requesting {:?}", url);
    println!("{}", serde_json::to_string_pretty(&form)?);

    let client = reqwest::blocking::Client::new();
    let mut resp: Value = client.post(&url).form(&form).send()?.json()?;

    println!("Response: {:#?}", resp);

    let encoded_items = resp
        .get("result")
        .and_then(|v| v.as_array())
        .ok_or("Missing array field `result` in server response")?;

    let mut decoded_items = Vec::with_capacity(encoded_items.len());
    for (idx, item) in encoded_items.iter().enumerate() {
        let encoded_str = item
            .as_str()
            .ok_or_else(|| format!("Element at result[{idx}] is not a string"))?;
        decoded_items.push(decode_item(encoded_str)?);
    }

    if let Some(obj) = resp.as_object_mut() {
        obj.insert("result".to_string(), Value::Array(decoded_items));
    }

    let pretty = serde_json::to_string_pretty(&resp)?;
    fs::write("trains.json", pretty)?;
    println!("Saved decoded response to trains.json");

    Ok(())
}
