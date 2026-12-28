# Kde vlak?

👉 [www.kdevlak.cz](https://www.kdevlak.cz/)

> [!CAUTION] 
> **DISCLAIMER: THIS CODE WAS VIBE-CODED!**<br/>
> Almost the entire codebase (backend, frontend, coordinate transformations, and UI) was generated iteratively with Gemini AI.<br/>
> If you need a fleshy human to contact: <business@oxydien.dev>

A real-time map of passenger trains and railway stations across the Czech Republic.

## Project Structure

- `server/` -- Rust + Rocket (`rocket_ws`, `rmp-serde`, `reqwest`) backend
- `client/` -- SolidJS 2.0 + Tailwind CSS v4 + `@msgpack/msgpack` + `@lucide/solid` frontend

## Running the Backend

### Initial Setup

Run the setup script from the repository root to verify the private submodules (`trainmap-lib`, `gatherer`) and download `utils/data/czech-map.geojson` and `utils/data/czech-tracks.geojson` from OpenStreetMap Overpass:

```bash
python3 setup.py
```

The backend reads configuration from environment variables in `server/core/src`:

| Variable | Default | Description |
| --- | --- | --- |
| `FRONTEND_PATH` | `../client/dist/client` | Path to built client static assets |
| `RTZ_SOURCE_URL` (or `BASE_URL`) | unset | Upstream train data source URL |
| `FETCH_INTERVAL_SECS` | `15` | Polling interval in seconds (minimum `1`) |
| `MAP_GEOJSON_PATH` | `utils/data/czech-map.geojson` | Country outline GeoJSON for vector map geometry |
| `RAILS_GEOJSON_PATH` | `utils/data/czech-tracks.geojson` | Railway network GeoJSON for vector rail layers and route pathing |
| `TRAINS_FALLBACK_FILE` | unset | Optional local JSON fallback for trains |
| `STATIONS_FALLBACK_FILE` | unset | Optional local JSON fallback for stations |
| `TRAIN_DETAIL_FALLBACK_FILE` | unset | Optional local JSON fallback for train details |

Example run from the repo root:

```bash
MAP_GEOJSON_PATH=/utils/to/czech-map.geojson \
RAILS_GEOJSON_PATH=utils/data/czech-tracks.geojson \
RTZ_SOURCE_URL=https://example.com/ \
cargo run --manifest-path server/Cargo.toml
```

---

<sub>Legal disclaimer: All information shown on this website is sourced from publicly available sources and is provided as-is without warranty of accuracy or availability.</sub>
