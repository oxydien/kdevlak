mod config;
mod decoder;
mod fetcher;
mod hub;
mod models;
mod ws;

use config::AppConfig;
use hub::TrainHub;
use rocket::fairing::AdHoc;
use rocket::routes;
use std::sync::Arc;

#[rocket::main]
async fn main() -> Result<(), rocket::Error> {
    let config = AppConfig::from_env();
    let hub = TrainHub::new(config);

    let bg_hub = Arc::clone(&hub);

    let _rocket = rocket::build()
        .manage(hub)
        .mount("/", routes![ws::health, ws::stations, ws::ws_trains])
        .attach(AdHoc::on_liftoff("Train Fetcher", move |_| {
            Box::pin(async move {
                rocket::tokio::spawn(bg_hub.run_fetch_loop());
            })
        }))
        .launch()
        .await?;

    Ok(())
}
