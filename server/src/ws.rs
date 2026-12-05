use crate::hub::TrainHub;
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

#[get("/ws/trains")]
pub fn ws_trains<'r>(ws: WebSocket, hub: &'r State<Arc<TrainHub>>) -> rocket_ws::Channel<'r> {
    let hub = Arc::clone(hub.inner());
    ws.channel(move |mut stream| {
        Box::pin(async move {
            let (_guard, mut rx) = hub.register_client();

            if let Some(initial) = hub.latest_bytes().await {
                if stream.send(Message::Binary(initial)).await.is_err() {
                    return Ok(());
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
                    incoming = stream.next() => {
                        match incoming {
                            Some(Ok(Message::Close(_))) | None => break,
                            Some(Ok(Message::Ping(payload))) => {
                                if stream.send(Message::Pong(payload)).await.is_err() {
                                    break;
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
