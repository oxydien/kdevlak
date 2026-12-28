use std::io;
use std::path::PathBuf;
use rocket::fs::NamedFile;
use rocket::{get, State};
use crate::config::AppConfig;

#[get("/")]
pub async fn index<'r>(config: &State<AppConfig>) -> io::Result<NamedFile> {
    NamedFile::open(format!("{}/index.html", config.frontend_path)).await
}

#[get("/<file..>", rank = 5)]
pub async fn assets<'r>(file: PathBuf, config: &State<AppConfig>) -> io::Result<NamedFile> {
    NamedFile::open(format!("{}/{}", config.frontend_path, file.to_str().unwrap_or(""))).await
}
