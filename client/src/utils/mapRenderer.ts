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

export interface RailChunk {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  path: Path2D;
}

export interface CompiledRailLayer {
  color: string;
  width: number;
  chunks: RailChunk[];
}

export interface CompiledMapGeometry {
  width: number;
  height: number;
  outlineColor: string;
  outlineStroke: number;
  outlinePath: Path2D;
  railLayers: CompiledRailLayer[];
  simpleRailChunks: RailChunk[];
}

const GRID_COLS = 20;
const GRID_ROWS = 12;
const NUM_RE = /-?\d+(?:\.\d+)?/g;

function parsePathBounds(pathStr: string): [number, number, number, number] | null {
  NUM_RE.lastIndex = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;

  while (true) {
    const mx = NUM_RE.exec(pathStr);
    if (!mx) break;
    const my = NUM_RE.exec(pathStr);
    if (!my) break;
    const x = parseFloat(mx[0]);
    const y = parseFloat(my[0]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    count++;
  }
  return count > 0 ? [minX, minY, maxX, maxY] : null;
}

function buildRailChunks(paths: string[], mapWidth: number, mapHeight: number): RailChunk[] {
  const buckets = new Map<
    number,
    { minX: number; minY: number; maxX: number; maxY: number; strs: string[] }
  >();

  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    const bounds = parsePathBounds(p);
    if (!bounds) continue;
    const [bMinX, bMinY, bMaxX, bMaxY] = bounds;
    const midX = (bMinX + bMaxX) * 0.5;
    const midY = (bMinY + bMaxY) * 0.5;
    const gx = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((midX / mapWidth) * GRID_COLS)));
    const gy = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((midY / mapHeight) * GRID_ROWS)));
    const key = gy * GRID_COLS + gx;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { minX: bMinX, minY: bMinY, maxX: bMaxX, maxY: bMaxY, strs: [] };
      buckets.set(key, bucket);
    } else {
      if (bMinX < bucket.minX) bucket.minX = bMinX;
      if (bMinY < bucket.minY) bucket.minY = bMinY;
      if (bMaxX > bucket.maxX) bucket.maxX = bMaxX;
      if (bMaxY > bucket.maxY) bucket.maxY = bMaxY;
    }
    bucket.strs.push(p);
  }

  const chunks: RailChunk[] = [];
  for (const b of buckets.values()) {
    chunks.push({
      minX: b.minX,
      minY: b.minY,
      maxX: b.maxX,
      maxY: b.maxY,
      path: new Path2D(b.strs.join('')),
    });
  }
  return chunks;
}

const compiledCache = new WeakMap<MapVectorData, CompiledMapGeometry>();

export function getCompiledMapGeometry(data: MapVectorData): CompiledMapGeometry {
  const cached = compiledCache.get(data);
  if (cached) return cached;

  const outlinePath = new Path2D(data.outline_paths.join(''));
  const allPaths: string[] = [];
  const railLayers: CompiledRailLayer[] = data.rail_layers.map((layer) => {
    for (let i = 0; i < layer.paths.length; i++) {
      allPaths.push(layer.paths[i]);
    }
    return {
      color: layer.color,
      width: layer.width,
      chunks: buildRailChunks(layer.paths, data.width, data.height),
    };
  });

  const compiled: CompiledMapGeometry = {
    width: data.width,
    height: data.height,
    outlineColor: data.outline_color,
    outlineStroke: data.outline_stroke,
    outlinePath,
    railLayers,
    simpleRailChunks: buildRailChunks(allPaths, data.width, data.height),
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
  simpleRails?: boolean;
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
  simpleRails = false,
  onFallbackImageLoad,
}: DrawMapBackgroundParams): void {
  const worldX = offsetX - panX * scale;
  const worldY = offsetY - panY * scale;
  const worldW = MAP_WIDTH * scale;
  const worldH = MAP_HEIGHT * scale;

  // Country outline + spatially-culled rail layers
  if (compiledMap) {
    const sx = worldW / compiledMap.width;
    const sy = worldH / compiledMap.height;
    const strokeDampen = zoom > 4 ? Math.pow(4 / zoom, 0.35) : 1;

    const viewMinX = (-worldX / worldW) * compiledMap.width;
    const viewMaxX = ((width - worldX) / worldW) * compiledMap.width;
    const viewMinY = (-worldY / worldH) * compiledMap.height;
    const viewMaxY = ((height - worldY) / worldH) * compiledMap.height;

    ctx.save();
    ctx.translate(worldX, worldY);
    ctx.scale(sx, sy);
    // Bevel/butt avoids expensive circular cap/join tessellation on thousands of segments in Firefox
    ctx.lineJoin = 'bevel';
    ctx.lineCap = 'butt';

    ctx.strokeStyle = compiledMap.outlineColor;
    ctx.lineWidth = compiledMap.outlineStroke * strokeDampen;
    ctx.stroke(compiledMap.outlinePath);

    if (simpleRails) {
      const chunks = compiledMap.simpleRailChunks;
      ctx.strokeStyle = THEME.map.simpleRail;
      ctx.lineWidth = 1.0 * strokeDampen;
      for (let c = 0; c < chunks.length; c++) {
        const ch = chunks[c];
        if (
          ch.maxX < viewMinX ||
          ch.minX > viewMaxX ||
          ch.maxY < viewMinY ||
          ch.minY > viewMaxY
        ) {
          continue;
        }
        ctx.stroke(ch.path);
      }
    } else {
      for (let i = 0; i < compiledMap.railLayers.length; i++) {
        const layer = compiledMap.railLayers[i];
        // Client-side LOD: skip finer/secondary rail layers when zoomed out
        if (zoom < 1.8 && i > 0 && layer.width < 0.9) continue;
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = layer.width * strokeDampen;
        const chunks = layer.chunks;
        for (let c = 0; c < chunks.length; c++) {
          const ch = chunks[c];
          if (
            ch.maxX < viewMinX ||
            ch.minX > viewMaxX ||
            ch.maxY < viewMinY ||
            ch.minY > viewMaxY
          ) {
            continue;
          }
          ctx.stroke(ch.path);
        }
      }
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

  // City references (batched dots, then labels)
  const sqrtZoom = Math.sqrt(zoom);
  const zoomFactor = Math.min(2.2, sqrtZoom) / sqrtZoom;
  const drawCities = (
    cities: typeof PROJECTED_MAJOR_CITIES,
    baseRadius: number,
    fontSize: number,
    alwaysLabel: boolean,
  ) => {
    const visibleLabels: { x: number; y: number; name: string; major: boolean }[] = [];

    ctx.beginPath();
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      const cx = offsetX + (city.x - panX) * scale;
      const cy = offsetY + (city.y - panY) * scale;
      if (cx < -60 || cx > width + 60 || cy < -20 || cy > height + 20) continue;

      const r = (city.major ? 3.2 : baseRadius) * zoomFactor;
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);

      if (alwaysLabel || city.major || zoom >= 1.5) {
        visibleLabels.push({ x: cx + r + 4, y: cy, name: city.name, major: Boolean(city.major) });
      }
    }
    ctx.fillStyle = THEME.map.cityDot;
    ctx.fill();
    ctx.strokeStyle = THEME.map.cityStroke;
    ctx.lineWidth = 0.75;
    ctx.stroke();

    if (visibleLabels.length > 0) {
      ctx.textBaseline = 'middle';
      ctx.fillStyle = THEME.map.cityLabel;
      let lastFont = '';
      for (let i = 0; i < visibleLabels.length; i++) {
        const lbl = visibleLabels[i];
        const font = `${lbl.major ? '600' : '400'} ${fontSize}px system-ui, sans-serif`;
        if (font !== lastFont) {
          ctx.font = font;
          lastFont = font;
        }
        ctx.fillText(lbl.name, lbl.x, lbl.y);
      }
    }
  };

  drawCities(PROJECTED_MAJOR_CITIES, 2.2, 10, false);
  if (zoom >= 2.2) {
    drawCities(PROJECTED_MINOR_CITIES, 1.8, 9, true);
  }
}
