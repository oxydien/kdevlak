import { THEME } from '../config/theme';
import type { MapVectorData } from '../types/map';
import {
  CZ_BOUNDS,
  MAJOR_CITIES,
  MAP_HEIGHT,
  MAP_WIDTH,
  MINOR_CITIES,
  projectLonLat,
} from './geo';

export interface CompiledRailLayer {
  color: string;
  width: number;
  path: Path2D;
}

export interface CompiledMapGeometry {
  width: number;
  height: number;
  outlineColor: string;
  outlineStroke: number;
  outlinePath: Path2D;
  railLayers: CompiledRailLayer[];
}

const compiledCache = new WeakMap<MapVectorData, CompiledMapGeometry>();

export function getCompiledMapGeometry(data: MapVectorData): CompiledMapGeometry {
  const cached = compiledCache.get(data);
  if (cached) return cached;

  const outlinePath = new Path2D(data.outline_paths.join(''));
  const railLayers: CompiledRailLayer[] = data.rail_layers.map((layer) => ({
    color: layer.color,
    width: layer.width,
    path: new Path2D(layer.paths.join('')),
  }));

  const compiled: CompiledMapGeometry = {
    width: data.width,
    height: data.height,
    outlineColor: data.outline_color,
    outlineStroke: data.outline_stroke,
    outlinePath,
    railLayers,
  };
  compiledCache.set(data, compiled);
  return compiled;
}

const PROJECTED_MAJOR_CITIES = MAJOR_CITIES.map((c) => ({
  ...c,
  ...projectLonLat(c.lon, c.lat),
}));

const PROJECTED_MINOR_CITIES = MINOR_CITIES.map((c) => ({
  ...c,
  ...projectLonLat(c.lon, c.lat),
}));

const LON_LINES = [13, 14, 15, 16, 17, 18].map((lon) => ({
  top: projectLonLat(lon, CZ_BOUNDS.maxLat),
  bottom: projectLonLat(lon, CZ_BOUNDS.minLat),
}));

const LAT_LINES = [49, 50, 51].map((lat) => ({
  left: projectLonLat(CZ_BOUNDS.minLon, lat),
  right: projectLonLat(CZ_BOUNDS.maxLon, lat),
}));

let fallbackOutlineImg: HTMLImageElement | null = null;
let fallbackTracksImg: HTMLImageElement | null = null;

function ensureFallbackImages(onLoad: () => void) {
  if (typeof Image === 'undefined') return;
  if (!fallbackOutlineImg) {
    fallbackOutlineImg = new Image();
    fallbackOutlineImg.onload = onLoad;
    fallbackOutlineImg.src = '/assets/cz-map.svg';
  }
  if (!fallbackTracksImg) {
    fallbackTracksImg = new Image();
    fallbackTracksImg.onload = onLoad;
    fallbackTracksImg.src = '/assets/cz-track-map.svg';
  }
}

export interface DrawMapBackgroundParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  panX: number;
  panY: number;
  zoom: number;
  compiledMap: CompiledMapGeometry | null;
  onFallbackImageLoad: () => void;
}

export function drawMapBackground({
  ctx,
  width,
  height,
  scale,
  offsetX,
  offsetY,
  panX,
  panY,
  zoom,
  compiledMap,
  onFallbackImageLoad,
}: DrawMapBackgroundParams): void {
  const worldX = offsetX - panX * scale;
  const worldY = offsetY - panY * scale;
  const worldW = MAP_WIDTH * scale;
  const worldH = MAP_HEIGHT * scale;

  // Map backdrop
  ctx.fillStyle = THEME.map.backdrop;
  ctx.fillRect(worldX, worldY, worldW, worldH);

  // Country outline + rail layers
  if (compiledMap) {
    const sx = worldW / compiledMap.width;
    const sy = worldH / compiledMap.height;
    const strokeDampen = zoom > 4 ? Math.pow(4 / zoom, 0.35) : 1;

    ctx.save();
    ctx.translate(worldX, worldY);
    ctx.scale(sx, sy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.strokeStyle = compiledMap.outlineColor;
    ctx.lineWidth = compiledMap.outlineStroke * strokeDampen;
    ctx.stroke(compiledMap.outlinePath);

    for (let i = 0; i < compiledMap.railLayers.length; i++) {
      const layer = compiledMap.railLayers[i];
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width * strokeDampen;
      ctx.stroke(layer.path);
    }
    ctx.restore();
  } else {
    ensureFallbackImages(onFallbackImageLoad);
    if (fallbackOutlineImg?.complete && fallbackOutlineImg.naturalWidth > 0) {
      ctx.drawImage(fallbackOutlineImg, worldX, worldY, worldW, worldH);
    }
    if (fallbackTracksImg?.complete && fallbackTracksImg.naturalWidth > 0) {
      ctx.drawImage(fallbackTracksImg, worldX, worldY, worldW, worldH);
    }
  }

  // WGS84 graticule
  ctx.save();
  ctx.strokeStyle = THEME.map.graticule;
  ctx.lineWidth = 0.75;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  for (let i = 0; i < LON_LINES.length; i++) {
    const line = LON_LINES[i];
    const x1 = offsetX + (line.top.x - panX) * scale;
    if (x1 < -2 || x1 > width + 2) continue;
    const y1 = offsetY + (line.top.y - panY) * scale;
    const y2 = offsetY + (line.bottom.y - panY) * scale;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1, y2);
  }
  for (let i = 0; i < LAT_LINES.length; i++) {
    const line = LAT_LINES[i];
    const y1 = offsetY + (line.left.y - panY) * scale;
    if (y1 < -2 || y1 > height + 2) continue;
    const x1 = offsetX + (line.left.x - panX) * scale;
    const x2 = offsetX + (line.right.x - panX) * scale;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y1);
  }
  ctx.stroke();
  ctx.restore();

  // City references
  const sqrtZoom = Math.sqrt(zoom);
  const drawCities = (
    cities: typeof PROJECTED_MAJOR_CITIES,
    baseRadius: number,
    fontSize: number,
    alwaysLabel: boolean,
  ) => {
    ctx.textBaseline = 'middle';
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      const cx = offsetX + (city.x - panX) * scale;
      const cy = offsetY + (city.y - panY) * scale;
      if (cx < -60 || cx > width + 60 || cy < -20 || cy > height + 20) continue;

      const r = (city.major ? 3.2 : baseRadius) / sqrtZoom * Math.min(2.2, sqrtZoom);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = THEME.map.cityDot;
      ctx.fill();
      ctx.strokeStyle = THEME.map.cityStroke;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      if (alwaysLabel || city.major || zoom >= 1.5) {
        ctx.font = `${city.major ? '600' : '400'} ${fontSize}px system-ui, sans-serif`;
        ctx.fillStyle = THEME.map.cityLabel;
        ctx.fillText(city.name, cx + r + 4, cy);
      }
    }
  };

  drawCities(PROJECTED_MAJOR_CITIES, 2.2, 10, false);
  if (zoom >= 2.2) {
    drawCities(PROJECTED_MINOR_CITIES, 1.8, 9, true);
  }
}
