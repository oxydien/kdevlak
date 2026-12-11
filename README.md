# Kde vlak?

👉 [www.kdevlak.cz](https://www.kdevlak.cz/)

> [!CAUTION] **DISCLAIMER: THIS CODE WAS VIBE-CODED!**<br/>
> Almost the entire codebase (backend, frontend, coordinate transformations, and UI) was generated iteratively with Gemini AI.

A real-time map of passenger trains and railway stations across the Czech Republic.

## Project Structure

- `server/` -- Rust + Rocket (`rocket_ws`, `rmp-serde`, `reqwest`) backend
- `client/` -- SolidJS 2.0 + Tailwind CSS v4 + `@msgpack/msgpack` + `@lucide/solid` frontend
- `helper/` -- Standalone Rust helper and sample `trains.json` / `stations.json` fixtures
- `trainmap-lib/` -- Data source lib

---

<sub>Legal disclaimer: All information shown on this website is sourced from publicly available sources and is provided as-is without warranty of accuracy or availability.</sub>
