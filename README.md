# Kde vlak?

👉 [www.kdevlak.cz](https://www.kdevlak.cz/)

> **DISCLAIMER: THIS CODE WAS VIBE-CODED!**
> Almost the entire codebase (backend, frontend, coordinate transformations, and UI) was generated iteratively with Gemini AI.

A real-time map of passenger trains and railway stations across the Czech Republic.

## Features

- **Live Train Telemetry**: Decodes Base64 + `YYYYMMDD` XOR-salted GeoJSON data from the upstream source and converts S-JTSK / Křovák East North (`EPSG:5514`) coordinates to WGS84 (`lat`, `lon`).
- **Efficient Binary Streaming**: Pushes positional MessagePack (`rmp_serde::to_vec`) snapshots over a Rocket WebSocket (`/ws/trains`) every 30 seconds — only fetching upstream when at least one client is connected.
- **Station Overlay**: Fetches railway stations (`Layers\ZeleznicniStanice`) and caches them in memory for 1 hour (`/api/stations`, MessagePack).
- **High-FPS Map**: SolidJS 2.0 frontend using a GPU-composited SVG background layer paired with a HiDPI `<canvas>` overlay for trains and stations, supporting mouse pan/zoom and mobile touch pan/pinch-to-zoom.
- **Filtering & Inspection**: Search by train number, name, route, station, or carrier; filter by train category, delay, or NAD/diversion; inspect full details and copy raw JSON.
- **Internationalization & Theming**: Built-in `cs-cz` and `en-us` translations (`client/src/i18n/`) and centralized color palette (`client/src/config/theme.ts`).

## Project Structure

- `server/` — Rust + Rocket (`rocket_ws`, `rmp-serde`, `reqwest`) backend
- `client/` — SolidJS 2.0 + Tailwind CSS v4 + `@msgpack/msgpack` + `@lucide/solid` frontend
- `helper/` — Standalone Rust helper and sample `trains.json` / `stations.json` fixtures

## Running Locally

### Backend (`server/`)

```bash
cd server
BASE_URL="https://mapy.spravazeleznic.cz" cargo run
```

Or run with local sample files:

```bash
cd server
TRAINS_FALLBACK_FILE="../helper/trains.json" STATIONS_FALLBACK_FILE="../helper/stations.json" cargo run
```

**Environment Variables:**
- `BASE_URL` — Upstream base URL (e.g. `https://mapy.spravazeleznic.cz`)
- `TRAINS_FALLBACK_FILE` — Optional path to a local trains JSON file when `BASE_URL` is unset
- `STATIONS_FALLBACK_FILE` — Optional path to a local stations JSON file when `BASE_URL` is unset
- `FETCH_INTERVAL_SECS` — Fetch interval in seconds (default: `30`)

### Frontend (`client/`)

```bash
cd client
bun install
bun run dev
```

Vite proxies `/ws` and `/api` to `http://127.0.0.1:8000` in development.

---

<sub>Legal disclaimer: All information shown on this website is sourced from publicly available sources and is provided as-is without warranty of accuracy or availability.</sub>
