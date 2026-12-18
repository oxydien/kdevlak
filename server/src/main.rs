mod config;
mod decoder;
mod fetcher;
mod hub;
mod ipws_service;
mod map_geometry;
mod models;
mod rail_graph;
mod ws;
mod frontend;

use config::AppConfig;
use hub::TrainHub;
use rocket::fairing::AdHoc;
use rocket::routes;
use std::sync::Arc;

#[rocket::main]
async fn main() -> Result<(), rocket::Error> {
    let config = AppConfig::from_env();
    let hub = TrainHub::new(config.clone());

    let bg_hub = Arc::clone(&hub);
    let tracking_hub = Arc::clone(&hub);

    let _rocket = rocket::build()
        .manage(hub)
        .manage(config)
        .mount("/", routes![
            ws::health,
            ws::stations,
            ws::ws_channel,
            ws::ws_trains,
            frontend::index,
            frontend::assets
        ])
        .attach(AdHoc::on_liftoff("Train Fetcher", move |_| {
            Box::pin(async move {
                rocket::tokio::spawn(bg_hub.run_fetch_loop());
                rocket::tokio::spawn(tracking_hub.run_tracking_loop());
            })
        }))
        .launch()
        .await?;

    Ok(())
}
