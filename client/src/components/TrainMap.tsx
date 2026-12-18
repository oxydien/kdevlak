import { Building2, MapPin, Minus, Plus, RotateCcw } from '@lucide/solid';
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
  rad: number | null;
}

interface ProjectedStation {
  station: Station;
  wx: number;
  wy: number;
  importance: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 64;

function getStationMinImportance(zoom: number): number {
  return zoom >= 4.0 ? -1 : zoom >= 2.0 ? 1.8 : 2.8;
}

export function TrainMap(props: TrainMapProps) {
  let containerRef: HTMLDivElement | undefined;
  let canvasRef: HTMLCanvasElement | undefined;

  const [size, setSize] = createSignal({ width: 1040, height: 600 });
  const [zoom, setZoom] = createSignal(1);
  const [pan, setPan] = createSignal({ x: 0, y: 0 });
  const [dragging, setDragging] = createSignal(false);
  const [hoveredTrain, setHoveredTrain] = createSignal<Train | null>(null);
  const [hoveredStation, setHoveredStation] = createSignal<Station | null>(null);
  const [fallbackTick, setFallbackTick] = createSignal(0);
  const [nowMs, setNowMs] = createSignal(Date.now());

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

  // Pre-project train coordinates only when the train list updates
  const projectedTrains = createMemo<ProjectedTrain[]>(() =>
    props.trains.map((train) => {
      const pt = projectLonLat(train.lon, train.lat);
      return {
        train,
        wx: pt.x,
        wy: pt.y,
        color: getTrainColor(train),
        rad: train.azimuth !== null ? (train.azimuth * Math.PI) / 180 : null,
      };
    }),
  );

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

  onSettled(() => {
    if (!containerRef) return;
    const updateSize = () => {
      if (!containerRef) return;
      const rect = containerRef.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(containerRef);
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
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

  // Redraw canvas whenever map geometry, stations, trains, camera, selection, hover, or size changes
  createEffect(
    () => ({
      items: projectedTrains(),
      stationItems: projectedStations(),
      compiledMap: compiledMap(),
      fallbackTick: fallbackTick(),
      showStations: props.showStations ?? true,
      cam: layout(),
      p: pan(),
      z: zoom(),
      s: size(),
      isDragging: dragging(),
      selectedId: props.selectedId,
      selectedStationSr70: props.selectedStationSr70 ?? null,
      trackedIds: props.trackedIds ?? [],
      trackedDetails: props.trackedDetails ?? {},
      trainPaths: props.trainPaths ?? {},
      nowMs: nowMs(),
      hoveredTrainId: hoveredTrain()?.id ?? null,
      hoveredStationSr70: hoveredStation()?.sr70 ?? null,
    }),
    (state) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!canvasRef) return;
        const dpr = window.devicePixelRatio || 1;
        const { width, height } = state.s;
        const targetW = Math.round(width * dpr);
        const targetH = Math.round(height * dpr);
        if (canvasRef.width !== targetW || canvasRef.height !== targetH) {
          canvasRef.width = targetW;
          canvasRef.height = targetH;
        }

        const ctx = canvasRef.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const { scale, offsetX, offsetY } = state.cam;
        const { x: panX, y: panY } = state.p;

        // 0. Draw map background (backdrop, country outline, rail layers, graticule, cities)
        drawMapBackground({
          ctx,
          width,
          height,
          scale,
          offsetX,
          offsetY,
          panX,
          panY,
          zoom: state.z,
          compiledMap: state.compiledMap,
          onFallbackImageLoad: () => setFallbackTick((n) => n + 1),
        });

        // 1. Draw stations (underneath trains)
        if (state.showStations && state.stationItems.length > 0) {
          const minImportance = getStationMinImportance(state.z);
          const labelMinImportance =
            state.z >= 12.5 ? -1 : state.z >= 7.8 ? 3 : state.z >= 2.2 ? 3.2 : 99;

          ctx.font = '500 10px system-ui, -apple-system, sans-serif';
          ctx.textBaseline = 'middle';

          for (let i = 0; i < state.stationItems.length; i++) {
            const st = state.stationItems[i];
            if (st.importance < minImportance) continue;

            const sx = offsetX + (st.wx - panX) * scale;
            const sy = offsetY + (st.wy - panY) * scale;
            if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) {
              continue;
            }

            const isMajor = st.importance >= 2.8;
            const isSelected = st.station.sr70 === state.selectedStationSr70;
            const isHovered = st.station.sr70 === state.hoveredStationSr70;
            const r = (isMajor ? 3 : 2) * (isSelected ? 1.45 : isHovered ? 1.5 : 1);

            if (isSelected) {
              ctx.beginPath();
              ctx.arc(sx, sy, r + 5, 0, Math.PI * 2);
              ctx.strokeStyle = THEME.map.selectionRing;
              ctx.lineWidth = 2;
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.rect(sx - r, sy - r, r * 2, r * 2);
            ctx.fillStyle =
              st.station.reconstruction > 0
                ? THEME.stations.reconstruction
                : isMajor
                  ? THEME.stations.majorDot
                  : THEME.stations.dot;
            ctx.fill();
            ctx.strokeStyle = THEME.stations.stroke;
            ctx.lineWidth = 1;
            ctx.stroke();

            if (st.importance >= labelMinImportance || isHovered || isSelected) {
              const tx = sx + r + 4;
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = THEME.map.labelStroke;
              ctx.strokeText(st.station.name, tx, sy);
              ctx.fillStyle = THEME.stations.label;
              ctx.fillText(st.station.name, tx, sy);
            }
          }
        }

        // 1b. Draw tracked train routes & predicted positions
        if (state.trackedIds.length > 0) {
          const lookup = stationLookup();
          for (const tid of state.trackedIds) {
            const tr = state.items.find((it) => it.train.id === tid)?.train;
            if (!tr) continue;
            const detail = state.trackedDetails[tid];
            const trainPath = state.trainPaths[tid];
            const pred = predictTrainPosition(tr, detail, lookup, state.nowMs, trainPath);

            if (trainPath && trainPath.segments.length > 0) {
              ctx.save();
              ctx.strokeStyle = THEME.ui.accent;
              ctx.lineWidth = 2.4;
              ctx.setLineDash([7, 4]);
              for (let sIdx = 0; sIdx < trainPath.segments.length; sIdx++) {
                const coords = trainPath.segments[sIdx].coords;
                if (coords.length < 2) continue;
                ctx.beginPath();
                for (let cIdx = 0; cIdx < coords.length; cIdx++) {
                  const rp = projectLonLat(coords[cIdx][1], coords[cIdx][0]);
                  const rx = offsetX + (rp.x - panX) * scale;
                  const ry = offsetY + (rp.y - panY) * scale;
                  if (cIdx === 0) ctx.moveTo(rx, ry);
                  else ctx.lineTo(rx, ry);
                }
                ctx.stroke();
              }
              ctx.setLineDash([]);
              for (let rIdx = 0; rIdx < pred.route.length; rIdx++) {
                const rp = projectLonLat(pred.route[rIdx].lon, pred.route[rIdx].lat);
                const rx = offsetX + (rp.x - panX) * scale;
                const ry = offsetY + (rp.y - panY) * scale;
                ctx.beginPath();
                ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
                ctx.fillStyle = THEME.ui.accent;
                ctx.fill();
              }
              ctx.restore();
            } else if (pred.route.length >= 2) {
              ctx.save();
              ctx.beginPath();
              for (let rIdx = 0; rIdx < pred.route.length; rIdx++) {
                const rp = projectLonLat(pred.route[rIdx].lon, pred.route[rIdx].lat);
                const rx = offsetX + (rp.x - panX) * scale;
                const ry = offsetY + (rp.y - panY) * scale;
                if (rIdx === 0) ctx.moveTo(rx, ry);
                else ctx.lineTo(rx, ry);
              }
              ctx.strokeStyle = THEME.ui.accent;
              ctx.lineWidth = 2.2;
              ctx.setLineDash([6, 4]);
              ctx.stroke();
              ctx.setLineDash([]);

              for (let rIdx = 0; rIdx < pred.route.length; rIdx++) {
                const rp = projectLonLat(pred.route[rIdx].lon, pred.route[rIdx].lat);
                const rx = offsetX + (rp.x - panX) * scale;
                const ry = offsetY + (rp.y - panY) * scale;
                ctx.beginPath();
                ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
                ctx.fillStyle = THEME.ui.accent;
                ctx.fill();
              }
              ctx.restore();
            }
          }
        }

        // 2. Draw trains (on top)
        const showAllLabels = state.z >= 3.2;
        const baseMarkerSize = Math.max(4.5, Math.min(8, 4.2 + Math.log2(state.z) * 1.1));

        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < state.items.length; i++) {
          const item = state.items[i];
          const sx = offsetX + (item.wx - panX) * scale;
          const sy = offsetY + (item.wy - panY) * scale;

          if (sx < -24 || sx > width + 24 || sy < -24 || sy > height + 24) {
            continue;
          }

          const isSelected = item.train.id === state.selectedId;
          const isHovered = item.train.id === state.hoveredTrainId;
          const isTracked = state.trackedIds && state.trackedIds.includes(item.train.id);
          const mult = isSelected ? 1.45 : isHovered ? 1.25 : 1;
          const r = baseMarkerSize * mult;

          if (isSelected) {
            ctx.beginPath();
            ctx.arc(sx, sy, r + 5, 0, Math.PI * 2);
            ctx.strokeStyle = THEME.map.selectionRing;
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          ctx.save();
          ctx.translate(sx, sy);
          if (item.rad !== null) {
            ctx.rotate(item.rad);
            ctx.beginPath();
            ctx.moveTo(0, -r * 1.35);
            ctx.lineTo(r * 0.95, r * 0.95);
            ctx.lineTo(0, r * 0.45);
            ctx.lineTo(-r * 0.95, r * 0.95);
            ctx.closePath();
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
          }
          ctx.fillStyle = item.color;
          ctx.fill();
          ctx.strokeStyle = isTracked ? THEME.trains.markerStrokeTracked : THEME.trains.markerStroke;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();

          if (showAllLabels || isSelected || isHovered) {
            const label = `${item.train.train_type} ${item.train.train_number}`;
            const tx = sx + r + 4;
            ctx.lineWidth = 3;
            ctx.strokeStyle = THEME.map.labelStroke;
            ctx.strokeText(label, tx, sy);
            ctx.fillStyle = THEME.map.labelText;
            ctx.fillText(label, tx, sy);
          }
        }
      });
    },
  );

  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    const oldZ = zoom();
    const newZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZ * factor));
    if (newZ === oldZ) return;

    const cam = layout();
    const oldPan = pan();
    const s = size();
    let localX = s.width / 2;
    let localY = s.height / 2;

    if (containerRef && clientX !== undefined && clientY !== undefined) {
      const rect = containerRef.getBoundingClientRect();
      localX = clientX - rect.left;
      localY = clientY - rect.top;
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

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const hitTestTrain = (clientX: number, clientY: number): Train | null => {
    if (!containerRef) return null;
    const rect = containerRef.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;

    const cam = layout();
    const p = pan();
    const items = projectedTrains();
    const hitRadiusSq = 18 * 18;

    let best: Train | null = null;
    let bestDistSq = hitRadiusSq;

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      const sx = cam.offsetX + (item.wx - p.x) * cam.scale;
      const sy = cam.offsetY + (item.wy - p.y) * cam.scale;
      const dx = lx - sx;
      const dy = ly - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = item.train;
      }
    }
    return best;
  };

  const hitTestStation = (clientX: number, clientY: number): Station | null => {
    if (props.showStations === false || !containerRef) return null;
    const rect = containerRef.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;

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
      const sy = cam.offsetY + (item.wy - p.y) * cam.scale;
      const dx = lx - sx;
      const dy = ly - sy;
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
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);

    if (activePointers.size === 1) {
      const p = pan();
      dragStart = { x: e.clientX, y: e.clientY, panX: p.x, panY: p.y, moved: false };
      setDragging(true);
    } else if (activePointers.size === 2 && containerRef) {
      const rect = containerRef.getBoundingClientRect();
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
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

    if (activePointers.size === 2 && pinchStart && containerRef) {
      const rect = containerRef.getBoundingClientRect();
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;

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
      const trainHit = hitTestTrain(e.clientX, e.clientY);
      setHoveredTrain(trainHit);
      setHoveredStation(trainHit ? null : hitTestStation(e.clientX, e.clientY));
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
          setHoveredTrain(null);
          setHoveredStation(null);
        }}
      />

      {/* Touch-friendly Map & Zoom Controls */}
      <div
        class="absolute top-3 right-3 flex flex-col gap-1 rounded-xl border p-1.5 shadow-xl backdrop-blur"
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
        <div class="my-0.5 h-px" style={{ 'background-color': THEME.ui.border }} />
        <button
          type="button"
          onClick={resetView}
          class="theme-hover-text theme-hover-surface flex h-10 w-10 items-center justify-center rounded-lg transition sm:h-8 sm:w-8"
          style={{ color: THEME.ui.textSecondary }}
          title={t('resetView')}
          aria-label={t('resetView')}
        >
          <RotateCcw size={15} />
        </button>
        <Show when={props.onToggleStations}>
          <button
            type="button"
            onClick={() => props.onToggleStations?.()}
            class="theme-hover-text theme-hover-surface flex h-10 w-10 items-center justify-center rounded-lg transition sm:h-8 sm:w-8"
            style={
              props.showStations !== false
                ? {
                    'background-color': `${THEME.ui.accent}33`,
                    color: THEME.ui.accent,
                  }
                : { color: THEME.ui.textSecondary }
            }
            title={t('stationsToggle')}
            aria-label={t('stationsToggle')}
          >
            <MapPin size={15} />
          </button>
        </Show>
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
