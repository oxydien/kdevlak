import { For, Show } from 'solid-js';
import { THEME } from '../config/theme';
import type { MapVectorData } from '../types/map';
import {
  CZ_BOUNDS,
  MAJOR_CITIES,
  MAP_HEIGHT,
  MAP_WIDTH,
  MINOR_CITIES,
  projectLonLat,
} from '../utils/geo';

export interface MapBackgroundProps {
  zoom: number;
  mapGeometry?: MapVectorData | null;
}

/**
 * Czech Republic map background layer.
 *
 * Replace or extend the contents of this `<g>` with your custom Czech Republic
 * SVG / GeoJSON paths or `<image>` aligned to `CZ_BOUNDS` (lon 12.05..18.90,
 * lat 48.52..51.08) inside the `0 0 1040 600` viewBox.
 */
export function MapBackground(props: MapBackgroundProps) {
  const lonLines = [13, 14, 15, 16, 17, 18];
  const latLines = [49, 50, 51];

  return (
    <g data-layer="czech-republic-background">
      {/* Subtle map backdrop (behind the image) */}
      <rect
        x={0}
        y={0}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        fill={THEME.map.backdrop}
        rx={8}
      />

      <Show
        when={props.mapGeometry}
        fallback={
          <>
            <image
              href="/assets/cz-map.svg"
              x={0}
              y={0}
              width={MAP_WIDTH}
              height={MAP_HEIGHT}
              preserveAspectRatio="none"
            />
            <image
              href="/assets/cz-track-map.svg"
              x={0}
              y={0}
              width={MAP_WIDTH}
              height={MAP_HEIGHT}
              preserveAspectRatio="none"
            />
          </>
        }
      >
        {(geom) => (
          <svg
            x={0}
            y={0}
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            viewBox={`0 0 ${geom().width} ${geom().height}`}
            preserveAspectRatio="none"
          >
            <g
              fill="none"
              stroke={geom().outline_color}
              stroke-width={geom().outline_stroke}
              stroke-linejoin="round"
              stroke-linecap="round"
            >
              <For each={geom().outline_paths}>
                {(d) => <path d={d} />}
              </For>
            </g>
            <g fill="none" stroke-linecap="round" stroke-linejoin="round">
              <For each={geom().rail_layers}>
                {(layer) => (
                  <For each={layer.paths}>
                    {(d) => (
                      <path
                        stroke={layer.color}
                        stroke-width={layer.width}
                        d={d}
                      />
                    )}
                  </For>
                )}
              </For>
            </g>
          </svg>
        )}
      </Show>

      {/* WGS84 Graticule */}
      <g
        stroke={THEME.map.graticule}
        stroke-width={0.75 / props.zoom}
        stroke-dasharray="4 4"
      >
        <For each={lonLines}>
          {(lon) => {
            const top = projectLonLat(lon, CZ_BOUNDS.maxLat);
            const bottom = projectLonLat(lon, CZ_BOUNDS.minLat);
            return <line x1={top.x} y1={top.y} x2={bottom.x} y2={bottom.y} />;
          }}
        </For>
        <For each={latLines}>
          {(lat) => {
            const left = projectLonLat(CZ_BOUNDS.minLon, lat);
            const right = projectLonLat(CZ_BOUNDS.maxLon, lat);
            return <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} />;
          }}
        </For>
      </g>

      {/* Major Czech cities for spatial orientation */}
      <g data-layer="city-references">
        <For each={MAJOR_CITIES}>
          {(city) => {
            const pt = projectLonLat(city.lon, city.lat);
            return (
              <g transform={`translate(${pt.x}, ${pt.y})`}>
                <circle
                  r={(city.major ? 3.2 : 2.2) / Math.sqrt(props.zoom)}
                  fill={THEME.map.cityDot}
                  stroke={THEME.map.cityStroke}
                  stroke-width={0.75 / Math.sqrt(props.zoom)}
                />
                <Show when={city.major || props.zoom >= 1.5}>
                  <text
                    x={6 / Math.sqrt(props.zoom)}
                    y={3 / Math.sqrt(props.zoom)}
                    fill={THEME.map.cityLabel}
                    font-size={`${10 / Math.sqrt(props.zoom)}px`}
                    font-family="system-ui, sans-serif"
                    font-weight={city.major ? '600' : '400'}
                    class="pointer-events-none select-none"
                  >
                    {city.name}
                  </text>
                </Show>
              </g>
            );
          }}
        </For>
      </g>

      {/* Minor Czech cities (visible when zoomed in) */}
      <Show when={props.zoom >= 2.2}>
        <g data-layer="minor-city-references">
          <For each={MINOR_CITIES}>
            {(city) => {
              const pt = projectLonLat(city.lon, city.lat);
              return (
                <g transform={`translate(${pt.x}, ${pt.y})`}>
                  <circle
                    r={1.8 / Math.sqrt(props.zoom)}
                    fill={THEME.map.cityDot}
                    stroke={THEME.map.cityStroke}
                    stroke-width={0.6 / Math.sqrt(props.zoom)}
                  />
                  <text
                    x={5 / Math.sqrt(props.zoom)}
                    y={2.5 / Math.sqrt(props.zoom)}
                    fill={THEME.map.cityLabel}
                    font-size={`${9 / Math.sqrt(props.zoom)}px`}
                    font-family="system-ui, sans-serif"
                    class="pointer-events-none select-none"
                  >
                    {city.name}
                  </text>
                </g>
              );
            }}
          </For>
        </g>
      </Show>
    </g>
  );
}
