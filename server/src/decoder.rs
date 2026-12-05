use crate::models::{Station, Train};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use chrono::{Duration, Local};
use serde_json::{Map, Value};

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

/// Decodes a single Base64 + YYYYMMDD-XOR-salted JSON item from the external source.
pub fn decode_item(encoded: &str) -> Result<Value, String> {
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

    Err("Deserialization failed: salt mismatch".to_string())
}

/// Converts S-JTSK / Křovák East North (EPSG:5514) coordinates `(x, y)` in meters
/// to WGS84 `(lat, lon)` in degrees using the CUZK 7-parameter Helmert transformation.
pub fn krovak_to_wgs84(x_east: f64, y_north: f64) -> (f64, f64) {
    let x = -y_north;
    let y = -x_east;

    let a = 6_377_397.155_f64;
    let f1 = 299.152_812_853_f64;
    let e2 = 1.0 - (1.0 - 1.0 / f1).powi(2);
    let e = e2.sqrt();

    let phi0 = 49.5_f64.to_radians();
    let sin_phi0 = phi0.sin();
    let cos_phi0 = phi0.cos();

    let r_sphere = a * (1.0 - e2).sqrt() / (1.0 - e2 * sin_phi0 * sin_phi0);
    let alpha = (1.0 + (e2 * cos_phi0.powi(4)) / (1.0 - e2)).sqrt();
    let u0 = (sin_phi0 / alpha).asin();
    let k = (std::f64::consts::FRAC_PI_4 + u0 / 2.0).tan()
        / ((std::f64::consts::FRAC_PI_4 + phi0 / 2.0)
            .tan()
            .powf(alpha)
            * ((1.0 - e * sin_phi0) / (1.0 + e * sin_phi0)).powf(alpha * e / 2.0));

    let s0 = 78.5_f64.to_radians();
    let n = s0.sin();
    let ro0 = 0.9999 * r_sphere / s0.tan();

    let ro = (x * x + y * y).sqrt();
    let eps = y.atan2(x);

    let d = eps / n;
    let t_s = (ro0 / ro).powf(1.0 / n) * (std::f64::consts::FRAC_PI_4 + s0 / 2.0).tan();
    let s = 2.0 * t_s.atan() - std::f64::consts::FRAC_PI_2;

    let uq = (59.0_f64 + 42.0 / 60.0 + 42.6969 / 3600.0).to_radians();
    let sin_u = uq.sin() * s.sin() - uq.cos() * s.cos() * d.cos();
    let u = sin_u.asin();

    let sin_dv = (d.sin() * s.cos()) / u.cos();
    let dv = sin_dv.asin();

    let lambda_ferro = dv / alpha;

    // Iterative latitude on Bessel ellipsoid from conformal sphere latitude u
    let mut phi = u;
    for _ in 0..8 {
        let sin_p = phi.sin();
        let t = ((std::f64::consts::FRAC_PI_4 + u / 2.0).tan() / k).powf(1.0 / alpha)
            * ((1.0 + e * sin_p) / (1.0 - e * sin_p)).powf(e / 2.0);
        phi = 2.0 * t.atan() - std::f64::consts::FRAC_PI_2;
    }

    // Ferro meridian offset: 17°40' = 17.6666666667° East of Greenwich
    let lambda_bessel = (24.0 + 50.0 / 60.0) * std::f64::consts::PI / 180.0 - lambda_ferro
        - (7.0 + 10.0 / 60.0) * std::f64::consts::PI / 180.0;
    // Wait: Ferro is 17°40' W of Greenwich, and Krovak longitude is measured West from Ferro!
    // lambda_greenwich = 17°40' - lambda_ferro? Wait:
    // In Krovak, lambda_ferro is measured West from Ferro? No, East from Ferro?
    // Let's check: Prague is ~14.4° E of Greenwich = 14.4° + 17.6667° = 32.0667° E of Ferro!
    // In Krovak, dv is measured from 42°30' E of Ferro (24°50' E of Greenwich)!
    // Specifically: lambda_greenwich = (42°30' - 17°40') - dv/alpha = 24°50' - dv/alpha!
    let _ = lambda_bessel;
    let lambda = (24.0 + 50.0 / 60.0) * std::f64::consts::PI / 180.0 - lambda_ferro;

    // Bessel 1841 -> Cartesian
    let sin_phi = phi.sin();
    let cos_phi = phi.cos();
    let nu = a / (1.0 - e2 * sin_phi * sin_phi).sqrt();
    let h = 250.0; // approximate mean elevation in CZ (meters)
    let x_b = (nu + h) * cos_phi * lambda.cos();
    let y_b = (nu + h) * cos_phi * lambda.sin();
    let z_b = (nu * (1.0 - e2) + h) * sin_phi;

    // 7-parameter Helmert transformation Bessel 1841 -> WGS84 (CUZK)
    let dx = 570.69_f64;
    let dy = 85.69_f64;
    let dz = 462.84_f64;
    let sc = 1.0 - 3.543e-6_f64;
    let rx = (-4.99821_f64 / 3600.0).to_radians();
    let ry = (-1.58676_f64 / 3600.0).to_radians();
    let rz = (-5.2611_f64 / 3600.0).to_radians();

    let x_w = dx + sc * (x_b + rz * y_b - ry * z_b);
    let y_w = dy + sc * (-rz * x_b + y_b + rx * z_b);
    let z_w = dz + sc * (ry * x_b - rx * y_b + z_b);

    // WGS84 Cartesian -> Geodetic
    let a_w = 6_378_137.0_f64;
    let f_w = 298.257_223_563_f64;
    let e2_w = 1.0 - (1.0 - 1.0 / f_w).powi(2);

    let lon_w = y_w.atan2(x_w);
    let p_w = (x_w * x_w + y_w * y_w).sqrt();
    let mut lat_w = (z_w / (p_w * (1.0 - e2_w))).atan();
    for _ in 0..5 {
        let sin_lw = lat_w.sin();
        let nu_w = a_w / (1.0 - e2_w * sin_lw * sin_lw).sqrt();
        lat_w = ((z_w + e2_w * nu_w * sin_lw) / p_w).atan();
    }

    (lat_w.to_degrees(), lon_w.to_degrees())
}

fn str_field(map: &Map<String, Value>, key: &str) -> String {
    map.get(key)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn opt_str_field(map: &Map<String, Value>, key: &str) -> Option<String> {
    map.get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}

fn i32_field(map: &Map<String, Value>, key: &str) -> i32 {
    map.get(key)
        .and_then(|v| v.as_i64())
        .map(|n| n as i32)
        .unwrap_or(0)
}

fn parse_azimuth(val: Option<&Value>) -> Option<f64> {
    match val? {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                trimmed.parse::<f64>().ok()
            }
        }
        _ => None,
    }
}

fn parse_feature(feature: &Value) -> Option<Train> {
    let obj = feature.as_object()?;
    let coords = obj
        .get("geometry")
        .and_then(|g| g.get("coordinates"))
        .and_then(|c| c.as_array())?;
    if coords.len() < 2 {
        return None;
    }
    let x = coords[0].as_f64()?;
    let y = coords[1].as_f64()?;
    let (lat, lon) = krovak_to_wgs84(x, y);

    let props = obj.get("properties")?.as_object()?;
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| str_field(props, "id"));

    Some(Train {
        id,
        lat,
        lon,
        x,
        y,
        azimuth: parse_azimuth(props.get("a")),
        train_type: str_field(props, "tt"),
        train_number: str_field(props, "tn"),
        train_name: str_field(props, "na"),
        carrier: str_field(props, "d"),
        carrier_id: str_field(props, "r"),
        origin: str_field(props, "fn"),
        destination: str_field(props, "ln"),
        confirmed_station: str_field(props, "cna"),
        confirmed_sr70: opt_str_field(props, "zst_sr70"),
        scheduled_dep: str_field(props, "cp"),
        expected_dep: str_field(props, "cr"),
        next_station: str_field(props, "nsn"),
        next_station_note: str_field(props, "nna"),
        next_station_sr70: str_field(props, "nsn70"),
        scheduled_arr: str_field(props, "nst"),
        expected_arr: str_field(props, "nsp"),
        delay_min: i32_field(props, "de"),
        delay_text: str_field(props, "pde"),
        flags: i32_field(props, "s"),
        diversion: i32_field(props, "di"),
    })
}

/// Decodes the top-level JSON response (supporting both encoded base64 strings
/// and already-decoded feature arrays).
pub fn decode_response(resp: Value) -> Result<(String, Vec<Train>), String> {
    let timestamp = resp
        .get("md")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let result_items = resp
        .get("result")
        .and_then(|v| v.as_array())
        .ok_or("Missing array field `result` in response")?;

    let mut trains = Vec::new();
    for item in result_items {
        let decoded = match item {
            Value::String(encoded) => decode_item(encoded)?,
            other => expand_keys(other.clone()),
        };

        if let Some(features) = decoded.as_array() {
            for feature in features {
                if let Some(train) = parse_feature(feature) {
                    trains.push(train);
                }
            }
        } else if let Some(train) = parse_feature(&decoded) {
            trains.push(train);
        }
    }

    Ok((timestamp, trains))
}

fn parse_station_feature(feature: &Value) -> Option<Station> {
    let obj = feature.as_object()?;
    let coords = obj
        .get("geometry")
        .and_then(|g| g.get("coordinates"))
        .and_then(|c| c.as_array())?;
    if coords.len() < 2 {
        return None;
    }
    let x = coords[0].as_f64()?;
    let y = coords[1].as_f64()?;
    let (lat, lon) = krovak_to_wgs84(x, y);

    let props = obj.get("properties")?.as_object()?;
    let sr70 = props
        .get("ZST_SR70")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let name = props
        .get("ZST_NAZEV")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let importance = props.get("CELKOVA_HODNOTA_C").and_then(|v| v.as_f64());
    let notification = i32_field(props, "notifikace");
    let reconstruction = i32_field(props, "isRekonstrukce");

    Some(Station {
        sr70,
        name,
        lat,
        lon,
        importance,
        notification,
        reconstruction,
    })
}

/// Decodes the unencrypted `ZeleznicniStanice` response into a list of stations.
pub fn decode_stations_response(resp: Value) -> Result<Vec<Station>, String> {
    let items = resp
        .get("result")
        .and_then(|v| v.as_array())
        .ok_or("Missing array field `result` in stations response")?;

    let mut stations = Vec::with_capacity(items.len());
    for feature in items {
        if let Some(station) = parse_station_feature(feature) {
            stations.push(station);
        }
    }
    Ok(stations)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_krovak_praha_bechovice() {
        // Praha-Běchovice from helper/trains.json: (-729184.95, -1045315.48)
        // Actual location is ~50.081° N, 14.614° E
        let (lat, lon) = krovak_to_wgs84(-729184.9541280947, -1045315.484541548);
        assert!(
            (lat - 50.08).abs() < 0.02,
            "Expected lat ~50.08, got {lat}"
        );
        assert!(
            (lon - 14.61).abs() < 0.02,
            "Expected lon ~14.61, got {lon}"
        );
    }

    #[test]
    fn test_decode_item_roundtrip() {
        let today = Local::now().date_naive().format("%Y%m%d").to_string();
        let key = today.as_bytes();
        let raw = r#"[{"g":{"c":[-729184.95,-1045315.48],"type":"Point"},"id":"T1","p":{"tt":"Os","tn":"8617","a":""}}]"#;
        let cipher: Vec<u8> = raw
            .as_bytes()
            .iter()
            .enumerate()
            .map(|(i, &b)| b ^ key[i % key.len()])
            .collect();
        let encoded = STANDARD.encode(cipher);
        let decoded = decode_item(&encoded).expect("decode_item should succeed");
        assert!(decoded.is_array());
        let train = parse_feature(&decoded[0]).expect("parse_feature should succeed");
        assert_eq!(train.train_type, "Os");
        assert_eq!(train.train_number, "8617");
        assert_eq!(train.azimuth, None);
    }

    #[test]
    fn test_decode_helper_trains_json_and_msgpack() {
        let path = "../helper/trains.json";
        if !std::path::Path::new(path).exists() {
            return;
        }
        let content = std::fs::read_to_string(path).unwrap();
        let val: Value = serde_json::from_str(&content).unwrap();
        let (ts, trains) = decode_response(val).unwrap();
        assert!(!ts.is_empty());
        assert_eq!(trains.len(), 541);
        for t in &trains {
            assert!(
                (48.0..=51.5).contains(&t.lat),
                "Train {} lat out of CZ bounds: {}",
                t.id,
                t.lat
            );
            assert!(
                (11.5..=19.5).contains(&t.lon),
                "Train {} lon out of CZ bounds: {}",
                t.id,
                t.lon
            );
        }
        let packed = rmp_serde::to_vec(&trains).unwrap();
        assert!(!packed.is_empty());
    }

    #[test]
    fn test_decode_helper_stations_json() {
        let path = "../helper/stations.json";
        if !std::path::Path::new(path).exists() {
            return;
        }
        let content = std::fs::read_to_string(path).unwrap();
        let val: Value = serde_json::from_str(&content).unwrap();
        let stations = decode_stations_response(val).unwrap();
        assert_eq!(stations.len(), 2620);
        assert_eq!(stations[0].name, "Praha hlavní nádraží");
        assert_eq!(stations[0].sr70, "57076");
        assert!((stations[0].lat - 50.083).abs() < 0.02);
        assert!((stations[0].lon - 14.435).abs() < 0.02);
    }
}
