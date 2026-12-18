use crate::hub::TrainHub;
use crate::models::{WsClientRequest, WsServerMessage};
use rocket::futures::{SinkExt, StreamExt};
use rocket::http::{ContentType, Status};
use rocket::serde::json::Json;
use rocket::{State, get};
use rocket_ws::{Message, WebSocket};
use serde::Serialize;
use std::sync::Arc;
use tokio::sync::broadcast::error::RecvError;

#[derive(Serialize)]
pub struct HealthResponse {
    status: &'static str,
    connected_clients: usize,
}

#[get("/api/health")]
pub fn health(hub: &State<Arc<TrainHub>>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        connected_clients: hub.client_count(),
    })
}

#[get("/api/stations")]
pub async fn stations(
    hub: &State<Arc<TrainHub>>,
) -> Result<(ContentType, Vec<u8>), (Status, String)> {
    let bytes = hub
        .get_stations_bytes()
        .await
        .map_err(|e| (Status::InternalServerError, e))?;
    Ok((ContentType::new("application", "msgpack"), bytes))
}

fn encode_ws_error(request_id: Option<String>, message: String) -> Option<Vec<u8>> {
    rmp_serde::to_vec(&WsServerMessage::Error {
        request_id,
        message,
    })
    .ok()
}

async fn handle_client_request(
    hub: &TrainHub,
    client_id: u64,
    req: WsClientRequest,
) -> Option<Vec<u8>> {
    match req {
        WsClientRequest::GetTrains { request_id } => match hub.latest_bytes().await {
            Some(bytes) => Some(bytes),
            None => encode_ws_error(request_id, "No train snapshot available yet".to_string()),
        },
        WsClientRequest::GetStations { request_id } => match hub.get_stations_ws_bytes().await {
            Ok(bytes) => Some(bytes),
            Err(err) => encode_ws_error(request_id, err),
        },
        WsClientRequest::GetMapGeometry {
            request_id,
            quality,
        } => {
            match hub
                .get_map_geometry_ws_bytes(quality.unwrap_or(crate::models::MapQuality::High))
                .await
            {
                Ok(bytes) => Some(bytes),
                Err(err) => encode_ws_error(request_id, err),
            }
        }
        WsClientRequest::GetTrainPath {
            request_id,
            id,
            train_type,
            train_number,
        } => match hub
            .get_train_path_ws_bytes(id, train_type, train_number)
            .await
        {
            Ok(bytes) => Some(bytes),
            Err(err) => encode_ws_error(request_id, err),
        },
        WsClientRequest::TrackTrain {
            id,
            train_type,
            train_number,
        } => {
            hub.subscribe_train(client_id, id, train_type, train_number)
                .await;
            None
        }
        WsClientRequest::UntrackTrain { id } => {
            hub.unsubscribe_train(client_id, &id).await;
            None
        }
        WsClientRequest::OpenStation { sr70, name } => {
            hub.subscribe_station(client_id, sr70, name).await;
            None
        }
        WsClientRequest::CloseStation { sr70 } => {
            hub.unsubscribe_station(client_id, &sr70).await;
            None
        }
        WsClientRequest::Ping { id } => rmp_serde::to_vec(&WsServerMessage::Pong { id }).ok(),
    }
}

fn ws_stream_channel(ws: WebSocket, hub: Arc<TrainHub>) -> rocket_ws::Channel<'static> {
    ws.channel(move |mut stream| {
        Box::pin(async move {
            let (client_id, _guard, mut rx, mut targeted_rx) = hub.register_client().await;

            if let Some(initial) = hub.latest_bytes().await {
                if stream.send(Message::Binary(initial)).await.is_err() {
                    return Ok(());
                }
            }

            // Send stations initially over the WebSocket channel
            match hub.get_stations_ws_bytes().await {
                Ok(stations_bytes) => {
                    if stream.send(Message::Binary(stations_bytes)).await.is_err() {
                        return Ok(());
                    }
                }
                Err(err) => {
                    eprintln!("[ws] Failed to send initial stations: {err}");
                }
            }

            loop {
                tokio::select! {
                    msg = rx.recv() => {
                        match msg {
                            Ok(bytes) => {
                                if stream.send(Message::Binary(bytes)).await.is_err() {
                                    break;
                                }
                            }
                            Err(RecvError::Lagged(skipped)) => {
                                eprintln!("[ws] Client lagged, skipped {skipped} snapshot(s)");
                            }
                            Err(RecvError::Closed) => break,
                        }
                    }
                    targeted = targeted_rx.recv() => {
                        match targeted {
                            Some(bytes) => {
                                if stream.send(Message::Binary(bytes)).await.is_err() {
                                    break;
                                }
                            }
                            None => break,
                        }
                    }
                    incoming = stream.next() => {
                        match incoming {
                            Some(Ok(Message::Close(_))) | None => break,
                            Some(Ok(Message::Ping(payload))) => {
                                if stream.send(Message::Pong(payload)).await.is_err() {
                                    break;
                                }
                            }
                            Some(Ok(Message::Binary(bytes))) => {
                                let reply = match rmp_serde::from_slice::<WsClientRequest>(&bytes) {
                                    Ok(req) => handle_client_request(&hub, client_id, req).await,
                                    Err(err) => encode_ws_error(None, format!("Invalid MessagePack request: {err}")),
                                };
                                if let Some(payload) = reply {
                                    if stream.send(Message::Binary(payload)).await.is_err() {
                                        break;
                                    }
                                }
                            }
                            Some(Ok(Message::Text(text))) => {
                                let reply = match serde_json::from_str::<WsClientRequest>(&text) {
                                    Ok(req) => handle_client_request(&hub, client_id, req).await,
                                    Err(err) => encode_ws_error(None, format!("Invalid JSON request: {err}")),
                                };
                                if let Some(payload) = reply {
                                    if stream.send(Message::Binary(payload)).await.is_err() {
                                        break;
                                    }
                                }
                            }
                            Some(Ok(_)) => {}
                            Some(Err(_)) => break,
                        }
                    }
                }
            }

            Ok(())
        })
    })
}

#[get("/ws")]
pub fn ws_channel(ws: WebSocket, hub: &State<Arc<TrainHub>>) -> rocket_ws::Channel<'static> {
    ws_stream_channel(ws, Arc::clone(hub.inner()))
}

#[get("/ws/trains")]
pub fn ws_trains(ws: WebSocket, hub: &State<Arc<TrainHub>>) -> rocket_ws::Channel<'static> {
    ws_stream_channel(ws, Arc::clone(hub.inner()))
}
