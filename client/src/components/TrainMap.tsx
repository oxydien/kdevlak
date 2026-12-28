import { Building2, Layers, MapPin, Minus, Plus, Waypoints } from '@lucide/solid';
import { Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js';
import { THEME } from '../config/theme';
import { t } from '../i18n';
import type { MapQuality, MapVectorData } from '../types/map';
import type { Station } from '../types/station';
import type { TrackedTrainDetail, TrainPathData } from '../types/tracking';
import { formatTrainTitle, getTrainColor, type Train } from '../types/train';
import { MAP_HEIGHT, MAP_WIDTH, projectLonLat } from '../utils/geo';
import { drawMapBackground, getCompiledMapGeometry } from '../utils/mapRenderer';
import { buildStationLookup, predictTrainPosition } from '../utils/prediction';

export interface TrainMapProps {
  trains: Train[];
  stations?: Station[];
  mapGeometry?: MapVectorData | null;
  mapGeometries?: Partial<Record<MapQuality, MapVectorData>>;
  onRequestMapQuality?: (quality: MapQuality) => void;
  showStations?: boolean;
  onToggleStations?: () => void;
  selectedId: string | null;
  selectedStationSr70?: string | null;
  trackedIds?: string[];
  trackedDetails?: Record<string, TrackedTrainDetail>;
  trainPaths?: Record<string, TrainPathData>;
  focusRequest: { lat: number; lon: number; seq: number } | null;
  onSelectTrain: (train: Train | null) => void;
  onSelectStation?: (station: Station | null) => void;
  onOpenAbout?: () => void;
}

interface ProjectedTrain {
  train: Train;
  wx: number;
  wy: number;
  color: string;
  cos: number;
  sin: number;
  hasAzimuth: boolean;
  label: string;
}

interface ProjectedStation {
  station: Station;
  wx: number;
  wy: number;
  importance: number;
}

interface LabelDrawItem {
  x: number;
  y: number;
  text: string;
  width: number;
}

interface BgCacheState {
  key: string;
  panX: number;
  panY: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  targetW: number;
  targetH: number;
  dpr: number;
  simpleRails: boolean;
  hasCompiled: boolean;
  fallbackTick: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 64;
const SIMPLE_RAILS_STORAGE_KEY = 'kdevlak.layer.simple_rails';
const BG_SETTLE_MS = 110;
const LABEL_BG = 'rgba(12, 13, 16, 0.74)';
const STATION_FONT = '500 10px system-ui, -apple-system, sans-serif';
const TRAIN_FONT = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';

function getStationMinImportance(zoom: number): number {
  return zoom >= 4.0 ? -1 : zoom >= 2.0 ? 1.8 : 2.8;
}

export function TrainMap(props: TrainMapProps) {
  let containerRef: HTMLDivElement | undefined;
  let canvasRef: HTMLCanvasElement | undefined;
  let bgCanvas: HTMLCanvasElement | undefined;
  let bgCache: BgCacheState | null = null;
  let bgSettleTimer: ReturnType<typeof setTimeout> | undefined;

  let containerRect: { left: number; top: number; width: number; height: number } = {
    left: 0,
    top: 0,
    width: 1040,
    height: 600,
  };

  const [size, setSize] = createSignal({ width: 1040, height: 600 });
  const [zoom, setZoom] = createSignal(1);
  const [pan, setPan] = createSignal({ x: 0, y: 0 });
  const [dragging, setDragging] = createSignal(false);
  const [layersOpen, setLayersOpen] = createSignal(false);
  const [simpleRails, setSimpleRails] = createSignal(false);
  const [hoveredTrain, setHoveredTrain] = createSignal<Train | null>(null);
  const [hoveredStation, setHoveredStation] = createSignal<Station | null>(null);
  const [fallbackTick, setFallbackTick] = createSignal(0);
  const [nowMs, setNowMs] = createSignal(Date.now());

  // Reusable per-frame scratch structures to avoid GC churn
  const colorBuckets = new Map<string, { item: ProjectedTrain; sx: number; sy: number }[]>();
  const trainLabelWidthCache = new Map<string, number>();
  const stationLabelWidthCache = new Map<string, number>();
  const stationLabels: LabelDrawItem[] = [];
  const trainLabels: LabelDrawItem[] = [];

  const activeMapGeometry = createMemo<MapVectorData | null>(() => {
    const map = props.mapGeometries;
    if (map) {
      return map.high ?? map.medium ?? map.low ?? props.mapGeometry ?? null;
    }
    return props.mapGeometry ?? null;
  });

  const compiledMap = createMemo(() => {
    const g = activeMapGeometry();
    return g ? getCompiledMapGeometry(g) : null;
  });

  const stationLookup = createMemo(() => buildStationLookup(props.stations ?? []));

  const trackedIdSet = createMemo(() => new Set(props.trackedIds ?? []));

  onSettled(() => {
    const timer = setInterval(() => {
      if ((props.trackedIds?.length ?? 0) > 0) {
        setNowMs(Date.now());
      }
    }, 1000);
    return () => clearInterval(timer);
  });

  const activePointers = new Map<number, { x: number; y: number }>();
  let dragStart = { x: 0, y: 0, panX: 0, panY: 0, moved: false };
  let pinchStart: {
    dist: number;
    zoom: number;
    worldMidX: number;
    worldMidY: number;
  } | null = null;
  let rafId = 0;
  let hoverRafId = 0;
  let pendingHoverCoords: { x: number; y: number } | null = null;

  // Pre-project train coordinates, trig values, and labels only when the train list updates
  const projectedTrains = createMemo<ProjectedTrain[]>(() =>
    props.trains.map((train) => {
      const pt = projectLonLat(train.lon, train.lat);
      const hasAzimuth = train.azimuth !== null;
      const rad = hasAzimuth ? (train.azimuth! * Math.PI) / 180 : 0;
      return {
        train,
        wx: pt.x,
        wy: pt.y,
        color: getTrainColor(train),
        cos: hasAzimuth ? Math.cos(rad) : 1,
        sin: hasAzimuth ? Math.sin(rad) : 0,
        hasAzimuth,
        label: `${train.train_type} ${train.train_number}`,
      };
    }),
  );

  const projectedTrainMap = createMemo(() => {
    const map = new Map<string, ProjectedTrain>();
    const list = projectedTrains();
    for (let i = 0; i < list.length; i++) {
      map.set(list[i].train.id, list[i]);
    }
    return map;
  });

  // Pre-project tracked train path coordinates once when trainPaths or trackedDetails change
  const projectedRouteMap = createMemo(() => {
    const out = new Map<string, { wx: number; wy: number }[][]>();
    const ids = props.trackedIds ?? [];
    for (let i = 0; i < ids.length; i++) {
      const tid = ids[i];
      const trainPath = props.trainPaths?.[tid];
      const detail = props.trackedDetails?.[tid];
      const rawLines: [number, number][][] =
        trainPath && trainPath.segments.length > 0
          ? trainPath.segments.map((s) => s.coords)
          : detail && detail.route_coords.length > 0
            ? detail.route_coords
            : [];
      if (rawLines.length > 0) {
        out.set(
          tid,
          rawLines.map((line) =>
            line.map((pt) => {
              const p = projectLonLat(pt[1], pt[0]);
              return { wx: p.x, wy: p.y };
            }),
          ),
        );
      }
    }
    return out;
  });

  // Pre-project station coordinates once when stations load
  const projectedStations = createMemo<ProjectedStation[]>(() =>
    (props.stations ?? []).map((station) => {
      const pt = projectLonLat(station.lon, station.lat);
      return {
        station,
        wx: pt.x,
        wy: pt.y,
        importance: station.importance ?? 0,
      };
    }),
  );

  const layout = createMemo(() => {
    const s = size();
    const z = zoom();
    const baseScale = Math.min(s.width / MAP_WIDTH, s.height / MAP_HEIGHT) || 1;
    const scale = baseScale * z;
    const offsetX = (s.width - MAP_WIDTH * baseScale) / 2;
    const offsetY = (s.height - MAP_HEIGHT * baseScale) / 2;
    return { baseScale, scale, offsetX, offsetY };
  });

  const clampPan = (x: number, y: number, z: number) => {
    const w = MAP_WIDTH / z;
    const h = MAP_HEIGHT / z;
    const marginX = w * 0.35;
    const marginY = h * 0.6;
    return {
      x: Math.max(-marginX, Math.min(MAP_WIDTH - w + marginX, x)),
      y: Math.max(-marginY, Math.min(MAP_HEIGHT - h + marginY, y)),
    };
  };

  const refreshContainerRect = () => {
    if (!containerRef) return;
    const rect = containerRef.getBoundingClientRect();
    containerRect = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (rect.width > 0 && rect.height > 0) {
      setSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height },
      );
    }
  };

  onSettled(() => {
    if (typeof window !== 'undefined') {
      const savedSimpleRails = window.localStorage.getItem(SIMPLE_RAILS_STORAGE_KEY);
      if (savedSimpleRails === '1' || savedSimpleRails === 'true') {
        setSimpleRails(true);
      }
    }
    if (!containerRef) return;
    refreshContainerRect();
    const observer = new ResizeObserver(refreshContainerRect);
    observer.observe(containerRef);
    window.addEventListener('resize', refreshContainerRect, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', refreshContainerRect);
      if (rafId) cancelAnimationFrame(rafId);
      if (hoverRafId) cancelAnimationFrame(hoverRafId);
      if (bgSettleTimer) clearTimeout(bgSettleTimer);
    };
  });

  // Center map when a train or station is focused from the sidebar/list
  createEffect(
    () => props.focusRequest,
    (req) => {
      if (!req) return;
      const targetZoom = Math.max(zoom(), 4.5);
      const pt = projectLonLat(req.lon, req.lat);
      const s = size();
      const baseScale = Math.min(s.width / MAP_WIDTH, s.height / MAP_HEIGHT) || 1;
      const newScale = baseScale * targetZoom;
      const offsetX = (s.width - MAP_WIDTH * baseScale) / 2;
      const offsetY = (s.height - MAP_HEIGHT * baseScale) / 2;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
      const targetScreenY = (isMobile ? 0.225 : 0.5) * s.height;

      const panX = pt.x - (0.5 * s.width - offsetX) / newScale;
      const panY = pt.y - (targetScreenY - offsetY) / newScale;

      setZoom(targetZoom);
      setPan(clampPan(panX, panY, targetZoom));
    },
  );

  const measureCached = (
    ctx: CanvasRenderingContext2D,
    cache: Map<string, number>,
    text: string,
  ): number => {
    let w = cache.get(text);
    if (w === undefined) {
      w = ctx.measureText(text).width;
      if (cache.size > 4000) cache.clear();
      cache.set(text, w);
    }
    return w;
  };

  const renderFrame = (forceBgRebuild = false) => {
    if (!canvasRef) return;
    const dpr = window.devicePixelRatio || 1;
    const s = size();
    const { width, height } = s;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvasRef.width !== targetW || canvasRef.height !== targetH) {
      canvasRef.width = targetW;
      canvasRef.height = targetH;
    }

    const ctx = canvasRef.getContext('2d', { alpha: false });
    if (!ctx) return;

    const cam = layout();
    const { scale, offsetX, offsetY } = cam;
    const p = pan();
    const panX = p.x;
    const panY = p.y;
    const z = zoom();
    const isSimpleRails = simpleRails();
    const cMap = compiledMap();
    const fbTick = fallbackTick();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = THEME.ui.bgPrimary;
    ctx.fillRect(0, 0, width, height);

    // 0. Draw or blit cached static map background
    if (typeof document !== 'undefined') {
      if (!bgCanvas) {
        bgCanvas = document.createElement('canvas');
      }
      const nextKey = `${targetW}x${targetH}|${dpr}|${panX.toFixed(3)},${panY.toFixed(3)}|${z.toFixed(4)}|${fbTick}|${cMap ? 'v' : 'f'}|${isSimpleRails ? 1 : 0}`;
      const sameStaticConfig =
        bgCache !== null &&
        bgCache.targetW === targetW &&
        bgCache.targetH === targetH &&
        bgCache.dpr === dpr &&
        bgCache.simpleRails === isSimpleRails &&
        bgCache.hasCompiled === Boolean(cMap) &&
        bgCache.fallbackTick === fbTick &&
        bgCanvas.width === targetW &&
        bgCanvas.height === targetH;

      const exactMatch = sameStaticConfig && bgCache!.key === nextKey;

      if (!exactMatch) {
        const ratio = sameStaticConfig ? scale / bgCache!.scale : 0;
        const dx = sameStaticConfig
          ? offsetX * (1 - ratio) + (bgCache!.panX - panX) * scale
          : 0;
        const dy = sameStaticConfig
          ? offsetY * (1 - ratio) + (bgCache!.panY - panY) * scale
          : 0;
        const canPreviewBlit =
          !forceBgRebuild &&
          sameStaticConfig &&
          ratio >= 0.25 &&
          ratio <= 4.0 &&
          Math.abs(dx) < width * 0.4 &&
          Math.abs(dy) < height * 0.4;

        if (canPreviewBlit) {
          // Instant GPU-scaled blit during continuous zoom/pan; schedule crisp vector rebuild
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(
            bgCanvas,
            dx * dpr,
            dy * dpr,
            bgCache!.targetW * ratio,
            bgCache!.targetH * ratio,
          );
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          if (bgSettleTimer) clearTimeout(bgSettleTimer);
          bgSettleTimer = setTimeout(() => {
            bgSettleTimer = undefined;
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
              rafId = 0;
              renderFrame(true);
            });
          }, BG_SETTLE_MS);
        } else {
          if (bgSettleTimer) {
            clearTimeout(bgSettleTimer);
            bgSettleTimer = undefined;
          }
          if (bgCanvas.width !== targetW || bgCanvas.height !== targetH) {
            bgCanvas.width = targetW;
            bgCanvas.height = targetH;
          }
          const bgCtx = bgCanvas.getContext('2d');
          if (bgCtx) {
            bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            bgCtx.clearRect(0, 0, width, height);
            drawMapBackground({
              ctx: bgCtx,
              width,
              height,
              scale,
              offsetX,
              offsetY,
              panX,
              panY,
              zoom: z,
              compiledMap: cMap,
              simpleRails: isSimpleRails,
              onFallbackImageLoad: () => setFallbackTick((n) => n + 1),
            });
            bgCache = {
              key: nextKey,
              panX,
              panY,
              scale,
              offsetX,
              offsetY,
              targetW,
              targetH,
              dpr,
              simpleRails: isSimpleRails,
              hasCompiled: Boolean(cMap),
              fallbackTick: fbTick,
            };
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(bgCanvas, 0, 0);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      } else {
        if (bgSettleTimer) {
          clearTimeout(bgSettleTimer);
          bgSettleTimer = undefined;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(bgCanvas, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    } else {
      drawMapBackground({
        ctx,
        width,
        height,
        scale,
        offsetX,
        offsetY,
        panX,
        panY,
        zoom: z,
        compiledMap: cMap,
        simpleRails: isSimpleRails,
        onFallbackImageLoad: () => setFallbackTick((n) => n + 1),
      });
    }

    const showStns = props.showStations ?? true;
    const stationItems = projectedStations();
    const selStationSr70 = props.selectedStationSr70 ?? null;
    const hovStationSr70 = hoveredStation()?.sr70 ?? null;

    // 1. Draw stations (batched by style bucket, labels in 2 fast passes without strokeText)
    if (showStns && stationItems.length > 0) {
      const minImportance = getStationMinImportance(z);
      const labelMinImportance = z >= 12.5 ? -1 : z >= 7.8 ? 3 : z >= 2.2 ? 3.2 : 99;

      stationLabels.length = 0;
      ctx.font = STATION_FONT;
      ctx.textBaseline = 'middle';

      const normalPts: { x: number; y: number; r: number }[] = [];
      const majorPts: { x: number; y: number; r: number }[] = [];
      const reconPts: { x: number; y: number; r: number }[] = [];
      const specialPts: {
        x: number;
        y: number;
        r: number;
        fill: string;
        isSelected: boolean;
      }[] = [];

      for (let i = 0; i < stationItems.length; i++) {
        const st = stationItems[i];
        if (st.importance < minImportance) continue;

        const sx = offsetX + (st.wx - panX) * scale;
        const sy = offsetY + (st.wy - panY) * scale;
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

        const isMajor = st.importance >= 2.8;
        const isSelected = st.station.sr70 === selStationSr70;
        const isHovered = st.station.sr70 === hovStationSr70;
        const r = (isMajor ? 3 : 2) * (isSelected ? 1.45 : isHovered ? 1.5 : 1);

        if (isSelected || isHovered) {
          specialPts.push({
            x: sx,
            y: sy,
            r,
            fill:
              st.station.reconstruction > 0
                ? THEME.stations.reconstruction
                : isMajor
                  ? THEME.stations.majorDot
                  : THEME.stations.dot,
            isSelected,
          });
        } else if (st.station.reconstruction > 0) {
          reconPts.push({ x: sx, y: sy, r });
        } else if (isMajor) {
          majorPts.push({ x: sx, y: sy, r });
        } else {
          normalPts.push({ x: sx, y: sy, r });
        }

        if (st.importance >= labelMinImportance || isHovered || isSelected) {
          const name = st.station.name;
          stationLabels.push({
            x: sx + r + 4,
            y: sy,
            text: name,
            width: measureCached(ctx, stationLabelWidthCache, name),
          });
        }
      }

      const drawStationBatch = (
        pts: { x: number; y: number; r: number }[],
        fillStyle: string,
      ) => {
        if (pts.length === 0) return;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          ctx.rect(pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
        }
        ctx.fillStyle = fillStyle;
        ctx.fill();
        ctx.strokeStyle = THEME.stations.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      };

      drawStationBatch(normalPts, THEME.stations.dot);
      drawStationBatch(majorPts, THEME.stations.majorDot);
      drawStationBatch(reconPts, THEME.stations.reconstruction);

      for (let i = 0; i < specialPts.length; i++) {
        const sp = specialPts[i];
        if (sp.isSelected) {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = THEME.map.selectionRing;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.rect(sp.x - sp.r, sp.y - sp.r, sp.r * 2, sp.r * 2);
        ctx.fillStyle = sp.fill;
        ctx.fill();
        ctx.strokeStyle = THEME.stations.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (stationLabels.length > 0) {
        if (!dragging()) {
          ctx.fillStyle = LABEL_BG;
          for (let i = 0; i < stationLabels.length; i++) {
            const lbl = stationLabels[i];
            ctx.fillRect(lbl.x - 2, lbl.y - 6, lbl.width + 4, 12);
          }
        }
        ctx.fillStyle = THEME.stations.label;
        for (let i = 0; i < stationLabels.length; i++) {
          const lbl = stationLabels[i];
          ctx.fillText(lbl.text, lbl.x, lbl.y);
        }
      }
    }

    // 1b. Draw tracked train routes & predicted positions
    const tracked = props.trackedIds ?? [];
    if (tracked.length > 0) {
      const lookup = stationLookup();
      const trainMap = projectedTrainMap();
      const routeMap = projectedRouteMap();
      const details = props.trackedDetails ?? {};
      const paths = props.trainPaths ?? {};
      const curNow = nowMs();

      for (let i = 0; i < tracked.length; i++) {
        const tid = tracked[i];
        const tr = trainMap.get(tid)?.train;
        if (!tr) continue;
        const pred = predictTrainPosition(tr, details[tid], lookup, curNow, paths[tid]);
        const routeLines = routeMap.get(tid);

        if (routeLines && routeLines.length > 0) {
          ctx.save();
          ctx.strokeStyle = THEME.ui.accent;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([7, 4]);
          for (let sIdx = 0; sIdx < routeLines.length; sIdx++) {
            const coords = routeLines[sIdx];
            if (coords.length < 2) continue;
            ctx.beginPath();
            for (let cIdx = 0; cIdx < coords.length; cIdx++) {
              const rx = offsetX + (coords[cIdx].wx - panX) * scale;
              const ry = offsetY + (coords[cIdx].wy - panY) * scale;
              if (cIdx === 0) ctx.moveTo(rx, ry);
              else ctx.lineTo(rx, ry);
            }
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.fillStyle = THEME.ui.accent;
          ctx.beginPath();
          for (let rIdx = 0; rIdx < pred.route.length; rIdx++) {
            const rp = projectLonLat(pred.route[rIdx].lon, pred.route[rIdx].lat);
            const rx = offsetX + (rp.x - panX) * scale;
            const ry = offsetY + (rp.y - panY) * scale;
            ctx.moveTo(rx + 2.8, ry);
            ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.restore();
        } else if (pred.route.length >= 2) {
          ctx.save();
          const projectedStops: { rx: number; ry: number }[] = [];
          ctx.beginPath();
          for (let rIdx = 0; rIdx < pred.route.length; rIdx++) {
            const rp = projectLonLat(pred.route[rIdx].lon, pred.route[rIdx].lat);
            const rx = offsetX + (rp.x - panX) * scale;
            const ry = offsetY + (rp.y - panY) * scale;
            projectedStops.push({ rx, ry });
            if (rIdx === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
          }
          ctx.strokeStyle = THEME.ui.accent;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = THEME.ui.accent;
          ctx.beginPath();
          for (let rIdx = 0; rIdx < projectedStops.length; rIdx++) {
            const st = projectedStops[rIdx];
            ctx.moveTo(st.rx + 2.8, st.ry);
            ctx.arc(st.rx, st.ry, 2.8, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 2. Draw trains (batched by color, special markers on top, labels without strokeText)
    const items = projectedTrains();
    const showAllLabels = z >= 3.2;
    const baseMarkerSize = Math.max(4.5, Math.min(8, 4.2 + Math.log2(z) * 1.1));
    const selId = props.selectedId;
    const hovTrainId = hoveredTrain()?.id ?? null;
    const trackedSet = trackedIdSet();

    for (const arr of colorBuckets.values()) {
      arr.length = 0;
    }
    trainLabels.length = 0;

    ctx.font = TRAIN_FONT;
    ctx.textBaseline = 'middle';

    const specialTrains: {
      item: ProjectedTrain;
      sx: number;
      sy: number;
      r: number;
      isSelected: boolean;
      isTracked: boolean;
    }[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const sx = offsetX + (item.wx - panX) * scale;
      const sy = offsetY + (item.wy - panY) * scale;
      if (sx < -24 || sx > width + 24 || sy < -24 || sy > height + 24) continue;

      const id = item.train.id;
      const isSelected = id === selId;
      const isHovered = id === hovTrainId;
      const isTracked = trackedSet.has(id);
      const mult = isSelected ? 1.45 : isHovered ? 1.25 : 1;
      const r = baseMarkerSize * mult;

      if (isSelected || isHovered || isTracked) {
        specialTrains.push({ item, sx, sy, r, isSelected, isTracked });
      } else {
        let bucket = colorBuckets.get(item.color);
        if (!bucket) {
          bucket = [];
          colorBuckets.set(item.color, bucket);
        }
        bucket.push({ item, sx, sy });
      }

      if (showAllLabels || isSelected || isHovered) {
        trainLabels.push({
          x: sx + r + 4,
          y: sy,
          text: item.label,
          width: measureCached(ctx, trainLabelWidthCache, item.label),
        });
      }
    }

    const addTrainShape = (item: ProjectedTrain, sx: number, sy: number, r: number) => {
      if (item.hasAzimuth) {
        const c = item.cos;
        const s = item.sin;
        const tipY = -r * 1.35;
        const wingX = r * 0.95;
        const wingY = r * 0.95;
        const notchY = r * 0.45;
        ctx.moveTo(sx - tipY * s, sy + tipY * c);
        ctx.lineTo(sx + wingX * c - wingY * s, sy + wingX * s + wingY * c);
        ctx.lineTo(sx - notchY * s, sy + notchY * c);
        ctx.lineTo(sx - wingX * c - wingY * s, sy - wingX * s + wingY * c);
        ctx.closePath();
      } else {
        const cr = r * 0.8;
        ctx.moveTo(sx + cr, sy);
        ctx.arc(sx, sy, cr, 0, Math.PI * 2);
      }
    };

    // Draw batched normal trains by color
    ctx.strokeStyle = THEME.trains.markerStroke;
    ctx.lineWidth = 1.2;
    for (const [color, bucket] of colorBuckets) {
      if (bucket.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i];
        addTrainShape(entry.item, entry.sx, entry.sy, baseMarkerSize);
      }
      ctx.fillStyle = color;
      ctx.fill();
      ctx.stroke();
    }

    // Draw selected / hovered / tracked trains on top
    for (let i = 0; i < specialTrains.length; i++) {
      const sp = specialTrains[i];
      if (sp.isSelected) {
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, sp.r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = THEME.map.selectionRing;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      addTrainShape(sp.item, sp.sx, sp.sy, sp.r);
      ctx.fillStyle = sp.item.color;
      ctx.fill();
      ctx.strokeStyle = sp.isTracked
        ? THEME.trains.markerStrokeTracked
        : THEME.trains.markerStroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Draw train labels in 2 fast passes (pill backing + fillText)
    if (trainLabels.length > 0) {
      ctx.fillStyle = LABEL_BG;
      for (let i = 0; i < trainLabels.length; i++) {
        const lbl = trainLabels[i];
        ctx.fillRect(lbl.x - 2, lbl.y - 6.5, lbl.width + 4, 13);
      }
      ctx.fillStyle = THEME.map.labelText;
      for (let i = 0; i < trainLabels.length; i++) {
        const lbl = trainLabels[i];
        ctx.fillText(lbl.text, lbl.x, lbl.y);
      }
    }
  };

  // Schedule canvas redraw when any visual dependency changes
  createEffect(
    () => [
      projectedTrains(),
      projectedStations(),
      compiledMap(),
      fallbackTick(),
      props.showStations,
      simpleRails(),
      layout(),
      pan(),
      zoom(),
      size(),
      dragging(),
      props.selectedId,
      props.selectedStationSr70,
      props.trackedIds,
      props.trackedDetails,
      props.trainPaths,
      nowMs(),
      hoveredTrain(),
      hoveredStation(),
    ],
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        renderFrame(false);
      });
    },
  );

  const toggleSimpleRails = () => {
    const next = !simpleRails();
    bgCache = null;
    setSimpleRails(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SIMPLE_RAILS_STORAGE_KEY, next ? '1' : '0');
    }
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      renderFrame(true);
    });
  };

  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    const oldZ = zoom();
    const newZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZ * factor));
    if (newZ === oldZ) return;

    const cam = layout();
    const oldPan = pan();
    const s = size();
    let localX = s.width / 2;
    let localY = s.height / 2;

    if (clientX !== undefined && clientY !== undefined) {
      localX = clientX - containerRect.left;
      localY = clientY - containerRect.top;
    }

    const worldX = oldPan.x + (localX - cam.offsetX) / cam.scale;
    const worldY = oldPan.y + (localY - cam.offsetY) / cam.scale;
    const newScale = cam.baseScale * newZ;
    const nextPan = clampPan(
      worldX - (localX - cam.offsetX) / newScale,
      worldY - (localY - cam.offsetY) / newScale,
      newZ,
    );

    setZoom(newZ);
    setPan(nextPan);

    // Keep active 1-pointer drag anchored if wheel-zooming while panning
    if (dragging() && activePointers.size === 1) {
      const [pt] = activePointers.values();
      dragStart.x = pt.x;
      dragStart.y = pt.y;
      dragStart.panX = nextPan.x;
      dragStart.panY = nextPan.y;
    }
  };

  const hitTestTrain = (clientX: number, clientY: number): Train | null => {
    const lx = clientX - containerRect.left;
    const ly = clientY - containerRect.top;

    const cam = layout();
    const p = pan();
    const items = projectedTrains();
    const hitRadiusSq = 18 * 18;

    let best: Train | null = null;
    let bestDistSq = hitRadiusSq;

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      const sx = cam.offsetX + (item.wx - p.x) * cam.scale;
      const dx = lx - sx;
      if (dx < -18 || dx > 18) continue;
      const sy = cam.offsetY + (item.wy - p.y) * cam.scale;
      const dy = ly - sy;
      if (dy < -18 || dy > 18) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = item.train;
      }
    }
    return best;
  };

  const hitTestStation = (clientX: number, clientY: number): Station | null => {
    if (props.showStations === false) return null;
    const lx = clientX - containerRect.left;
    const ly = clientY - containerRect.top;

    const cam = layout();
    const p = pan();
    const minImportance = getStationMinImportance(zoom());
    const items = projectedStations();
    const hitRadiusSq = 12 * 12;

    let best: Station | null = null;
    let bestDistSq = hitRadiusSq;

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.importance < minImportance) continue;
      const sx = cam.offsetX + (item.wx - p.x) * cam.scale;
      const dx = lx - sx;
      if (dx < -12 || dx > 12) continue;
      const sy = cam.offsetY + (item.wy - p.y) * cam.scale;
      const dy = ly - sy;
      if (dy < -12 || dy > 12) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = item.station;
      }
    }
    return best;
  };

  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    zoomAt(factor, e.clientX, e.clientY);
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (layersOpen()) setLayersOpen(false);
    refreshContainerRect();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);

    if (activePointers.size === 1) {
      const p = pan();
      dragStart = { x: e.clientX, y: e.clientY, panX: p.x, panY: p.y, moved: false };
      setDragging(true);
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2 - containerRect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - containerRect.top;
      const cam = layout();
      const p = pan();
      pinchStart = {
        dist: Math.max(dist, 1),
        zoom: zoom(),
        worldMidX: p.x + (midX - cam.offsetX) / cam.scale,
        worldMidY: p.y + (midY - cam.offsetY) / cam.scale,
      };
      dragStart.moved = true;
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2 && pinchStart) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2 - containerRect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - containerRect.top;

      const newZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, pinchStart.zoom * (dist / pinchStart.dist)),
      );
      const cam = layout();
      const newScale = cam.baseScale * newZoom;
      setZoom(newZoom);
      setPan(
        clampPan(
          pinchStart.worldMidX - (midX - cam.offsetX) / newScale,
          pinchStart.worldMidY - (midY - cam.offsetY) / newScale,
          newZoom,
        ),
      );
      return;
    }

    if (dragging() && activePointers.size === 1) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStart.moved = true;
      }
      const cam = layout();
      setPan(
        clampPan(
          dragStart.panX - dx / cam.scale,
          dragStart.panY - dy / cam.scale,
          zoom(),
        ),
      );
      return;
    }

    if (e.pointerType === 'mouse') {
      pendingHoverCoords = { x: e.clientX, y: e.clientY };
      if (!hoverRafId) {
        hoverRafId = requestAnimationFrame(() => {
          hoverRafId = 0;
          if (!pendingHoverCoords) return;
          const { x, y } = pendingHoverCoords;
          pendingHoverCoords = null;
          const trainHit = hitTestTrain(x, y);
          setHoveredTrain(trainHit);
          setHoveredStation(trainHit ? null : hitTestStation(x, y));
        });
      }
    }
  };

  const handlePointerUp = (e: PointerEvent) => {
    activePointers.delete(e.pointerId);
    try {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (activePointers.size < 2) {
      pinchStart = null;
    }

    if (activePointers.size === 1) {
      const [remaining] = activePointers.values();
      const p = pan();
      dragStart = {
        x: remaining.x,
        y: remaining.y,
        panX: p.x,
        panY: p.y,
        moved: true,
      };
    } else if (activePointers.size === 0) {
      const wasMoved = dragStart.moved;
      setDragging(false);
      if (!wasMoved) {
        const trainHit = hitTestTrain(e.clientX, e.clientY);
        if (trainHit) {
          props.onSelectTrain(trainHit);
        } else {
          const stationHit = hitTestStation(e.clientX, e.clientY);
          if (stationHit) {
            props.onSelectStation?.(stationHit);
          } else {
            props.onSelectTrain(null);
            props.onSelectStation?.(null);
          }
        }
      }
    }
  };

  return (
    <div
      ref={containerRef}
      class="relative h-full w-full overflow-hidden select-none"
      style={{ 'background-color': THEME.ui.bgPrimary }}
    >
      {/* Unified high-FPS Canvas for map geometry, stations, train markers & interaction */}
      <canvas
        ref={canvasRef}
        class={[
          'absolute inset-0 h-full w-full touch-none',
          dragging()
            ? 'cursor-grabbing'
            : hoveredTrain() || hoveredStation()
              ? 'cursor-pointer'
              : 'cursor-grab',
        ]}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          pendingHoverCoords = null;
          setHoveredTrain(null);
          setHoveredStation(null);
        }}
      />

      {/* Top-right Map Controls: Zoom section + Layers section */}
      <div class="absolute top-3 right-3 flex flex-col gap-2">
        {/* Zoom Controls */}
        <div
          class="flex flex-col gap-1 rounded-xl border p-1.5 shadow-xl backdrop-blur"
          style={{
            'background-color': `${THEME.ui.bgSurface}e6`,
            'border-color': THEME.ui.border,
          }}
        >
          <button
            type="button"
            onClick={() => zoomAt(1.4)}
            class="theme-hover-surface flex h-10 w-10 items-center justify-center rounded-lg transition sm:h-8 sm:w-8"
            style={{ color: THEME.ui.textPrimary }}
            title={t('zoomIn')}
            aria-label={t('zoomIn')}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(0.7)}
            class="theme-hover-surface flex h-10 w-10 items-center justify-center rounded-lg transition sm:h-8 sm:w-8"
            style={{ color: THEME.ui.textPrimary }}
            title={t('zoomOut')}
            aria-label={t('zoomOut')}
          >
            <Minus size={16} />
          </button>
        </div>

        {/* Layers / Rendering Options Toggle */}
        <div class="relative">
          <div
            class="flex flex-col gap-1 rounded-xl border p-1.5 shadow-xl backdrop-blur"
            style={{
              'background-color': `${THEME.ui.bgSurface}e6`,
              'border-color': THEME.ui.border,
            }}
          >
            <button
              type="button"
              onClick={() => setLayersOpen((prev) => !prev)}
              class="theme-hover-text theme-hover-surface flex h-10 w-10 items-center justify-center rounded-lg transition sm:h-8 sm:w-8"
              style={
                layersOpen()
                  ? {
                      'background-color': `${THEME.ui.accent}33`,
                      color: THEME.ui.accent,
                    }
                  : { color: THEME.ui.textPrimary }
              }
              title={t('layersTitle')}
              aria-label={t('layersTitle')}
              aria-expanded={layersOpen() ? 'true' : 'false'}
            >
              <Layers size={15} />
            </button>
          </div>

          <Show when={layersOpen()}>
            <div
              class="absolute top-0 right-full mr-2 flex min-w-44 flex-col gap-1 rounded-xl border p-2 shadow-xl backdrop-blur"
              style={{
                'background-color': `${THEME.ui.bgSurface}f2`,
                'border-color': THEME.ui.border,
              }}
              role="group"
              aria-label={t('layersTitle')}
            >
              <div
                class="px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase"
                style={{ color: THEME.ui.textMuted }}
              >
                {t('layersTitle')}
              </div>
              <Show when={props.onToggleStations}>
                <button
                  type="button"
                  onClick={() => props.onToggleStations?.()}
                  class="theme-hover-surface flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition"
                  style={{
                    color:
                      props.showStations !== false
                        ? THEME.ui.textPrimary
                        : THEME.ui.textSecondary,
                  }}
                  aria-pressed={props.showStations !== false ? 'true' : 'false'}
                >
                  <span class="flex items-center gap-2">
                    <MapPin
                      size={14}
                      style={{
                        color:
                          props.showStations !== false
                            ? THEME.ui.accent
                            : THEME.ui.textSecondary,
                      }}
                    />
                    <span>{t('stationsSection')}</span>
                  </span>
                  <span
                    class="h-2 w-2 rounded-full transition"
                    style={{
                      'background-color':
                        props.showStations !== false
                          ? THEME.ui.accent
                          : THEME.ui.border,
                    }}
                  />
                </button>
              </Show>
              <button
                type="button"
                onClick={toggleSimpleRails}
                class="theme-hover-surface flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition"
                style={{
                  color: simpleRails() ? THEME.ui.textPrimary : THEME.ui.textSecondary,
                }}
                aria-pressed={simpleRails() ? 'true' : 'false'}
              >
                <span class="flex items-center gap-2">
                  <Waypoints
                    size={14}
                    style={{
                      color: simpleRails() ? THEME.ui.accent : THEME.ui.textSecondary,
                    }}
                  />
                  <span>{t('simpleRailsToggle')}</span>
                </span>
                <span
                  class="h-2 w-2 rounded-full transition"
                  style={{
                    'background-color': simpleRails() ? THEME.ui.accent : THEME.ui.border,
                  }}
                />
              </button>
            </div>
          </Show>
        </div>
      </div>

      {/* Desktop Hover Tooltip (Train or Station) */}
      <Show when={hoveredTrain()}>
        {(train) => (
          <div
            class="pointer-events-none absolute bottom-8 left-4 z-10 hidden max-w-xs rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur sm:block"
            style={{
              'background-color': `${THEME.ui.bgSurface}f2`,
              'border-color': THEME.ui.border,
            }}
          >
            <div class="flex items-center gap-2">
              <span
                class="inline-block h-2.5 w-2.5 rounded-full"
                style={{ 'background-color': getTrainColor(train()) }}
              />
              <span class="font-semibold" style={{ color: THEME.ui.textPrimary }}>
                {formatTrainTitle(train())}
              </span>
              <Show when={train().delay_min > 0}>
                <span
                  class="rounded px-1.5 py-0.5 font-mono text-[11px] font-medium"
                  style={{
                    'background-color': `${THEME.ui.accent}33`,
                    color: THEME.ui.accent,
                  }}
                >
                  +{train().delay_min} min
                </span>
              </Show>
            </div>
            <div class="mt-1" style={{ color: THEME.ui.textPrimary }}>
              {train().origin} → {train().destination}
            </div>
            <div class="mt-0.5" style={{ color: THEME.ui.textSecondary }}>
              {t('nextShort')}:{' '}
              <span style={{ color: THEME.ui.textPrimary }}>
                {train().next_station || '—'}
              </span>
            </div>
          </div>
        )}
      </Show>

      <Show when={!hoveredTrain() && hoveredStation()}>
        {(station) => (
          <div
            class="pointer-events-none absolute bottom-8 left-4 z-10 hidden max-w-xs rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur sm:block"
            style={{
              'background-color': `${THEME.ui.bgSurface}f2`,
              'border-color': THEME.ui.border,
            }}
          >
            <div class="flex items-center gap-2">
              <Building2 size={14} style={{ color: THEME.ui.textSecondary }} />
              <span class="font-semibold" style={{ color: THEME.ui.textPrimary }}>
                {station().name}
              </span>
              <span class="font-mono text-[11px]" style={{ color: THEME.ui.textMuted }}>
                SR70:{station().sr70}
              </span>
            </div>
            <Show when={station().reconstruction > 0}>
              <div
                class="mt-1 text-[11px] font-medium"
                style={{ color: THEME.stations.reconstruction }}
              >
                {t('reconstruction')}
              </div>
            </Show>
          </div>
        )}
      </Show>

      {/* Bottom-left watermark */}
      <button
        type="button"
        onClick={() => props.onOpenAbout?.()}
        class="theme-hover-text absolute bottom-1 left-1 z-10 text-[8px] opacity-75 transition hover:opacity-100"
        style={{ color: THEME.ui.textMuted }}
      >
        Vibe-coded with Gemini by oxydien
      </button>

      {/* Map Legend */}
      <div
        class="pointer-events-none absolute right-4 bottom-4 hidden items-center gap-3 rounded-xl border px-3 py-2 text-[11px] backdrop-blur md:flex"
        style={{
          'background-color': `${THEME.ui.bgSurface}d9`,
          'border-color': THEME.ui.border,
          color: THEME.ui.textSecondary,
        }}
      >
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.express }}
          />
          EC/IC/Ex
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.fast }}
          />
          R/Sp
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.regional }}
          />
          Os
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.delayModerate }}
          />
          +5m
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.delayHeavy }}
          />
          +15m
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="h-2.5 w-2.5 rounded-full"
            style={{ 'background-color': THEME.trains.nadBus }}
          />
          {t('legendNad')}
        </span>
      </div>
    </div>
  );
}
