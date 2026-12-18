import type { Station } from '../types/station';
import type { TrackedTrainDetail, TrainPathData } from '../types/tracking';
import type { Train } from '../types/train';

export interface RoutePoint {
  name: string;
  lat: number;
  lon: number;
  arrival_ms: number | null;
  departure_ms: number | null;
}

export interface PredictedTrainState {
  route: RoutePoint[];
  predictedLat: number | null;
  predictedLon: number | null;
  progress: number | null;
  fromStop: string | null;
  toStop: string | null;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function buildStationLookup(stations: Station[]): Map<string, Station> {
  const map = new Map<string, Station>();
  for (const st of stations) {
    map.set(normalizeName(st.name), st);
  }
  return map;
}

function interpolateAlongPolyline(
  coords: [number, number][],
  t: number,
): [number, number] | null {
  if (coords.length === 0) return null;
  if (coords.length === 1 || t <= 0) return coords[0];
  if (t >= 1) return coords[coords.length - 1];

  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const d = Math.hypot(
      coords[i + 1][0] - coords[i][0],
      coords[i + 1][1] - coords[i][1],
    );
    lengths.push(d);
    total += d;
  }
  if (total <= 0) return coords[0];

  const target = t * total;
  let acc = 0;
  for (let i = 0; i < lengths.length; i++) {
    const segLen = lengths[i];
    if (acc + segLen >= target) {
      const localT = segLen > 0 ? (target - acc) / segLen : 0;
      const a = coords[i];
      const b = coords[i + 1];
      return [a[0] + (b[0] - a[0]) * localT, a[1] + (b[1] - a[1]) * localT];
    }
    acc += segLen;
  }
  return coords[coords.length - 1];
}

function findSegmentCoords(
  trainPath: TrainPathData | undefined,
  fromStop: string,
  toStop: string,
): [number, number][] | null {
  if (!trainPath || trainPath.segments.length === 0) return null;
  const fromNorm = normalizeName(fromStop);
  const toNorm = normalizeName(toStop);
  const exact = trainPath.segments.find(
    (s) =>
      normalizeName(s.from_station) === fromNorm &&
      normalizeName(s.to_station) === toNorm,
  );
  return exact && exact.coords.length >= 2 ? exact.coords : null;
}

export function predictTrainPosition(
  train: Train,
  detail: TrackedTrainDetail | undefined,
  stationLookup: Map<string, Station>,
  nowMs: number,
  trainPath?: TrainPathData,
): PredictedTrainState {
  if (!detail || detail.stops.length === 0) {
    return {
      route: [],
      predictedLat: null,
      predictedLon: null,
      progress: null,
      fromStop: null,
      toStop: null,
    };
  }

  const route: RoutePoint[] = [];
  for (const stop of detail.stops) {
    const matched = stationLookup.get(normalizeName(stop.name));
    if (matched) {
      route.push({
        name: stop.name,
        lat: matched.lat,
        lon: matched.lon,
        arrival_ms: stop.arrival_ms,
        departure_ms: stop.departure_ms,
      });
    }
  }

  if (route.length < 2) {
    return {
      route,
      predictedLat: route[0]?.lat ?? null,
      predictedLon: route[0]?.lon ?? null,
      progress: null,
      fromStop: route[0]?.name ?? null,
      toStop: null,
    };
  }

  const delayMs = (detail.delay_min ?? train.delay_min ?? 0) * 60_000;

  // 1. Time-based interpolation along route stops adjusted by delay
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const startMs = a.departure_ms ?? a.arrival_ms;
    const endMs = b.arrival_ms ?? b.departure_ms;
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    const adjStart = startMs + delayMs;
    const adjEnd = endMs + delayMs;
    if (nowMs >= adjStart && nowMs <= adjEnd) {
      const t = Math.max(0, Math.min(1, (nowMs - adjStart) / (adjEnd - adjStart)));
      const segCoords = findSegmentCoords(trainPath, a.name, b.name);
      const pos = segCoords ? interpolateAlongPolyline(segCoords, t) : null;
      return {
        route,
        predictedLat: pos ? pos[0] : a.lat + (b.lat - a.lat) * t,
        predictedLon: pos ? pos[1] : a.lon + (b.lon - a.lon) * t,
        progress: t,
        fromStop: a.name,
        toStop: b.name,
      };
    }
  }

  // 2. Fallback: match confirmed_station -> next_station
  const confNorm = normalizeName(train.confirmed_station);
  const nextNorm = normalizeName(train.next_station);
  const confIdx = route.findIndex((p) => normalizeName(p.name) === confNorm);
  const nextIdx = route.findIndex((p) => normalizeName(p.name) === nextNorm);
  if (confIdx >= 0 && nextIdx > confIdx) {
    const a = route[confIdx];
    const b = route[nextIdx];
    const segCoords = findSegmentCoords(trainPath, a.name, b.name);
    const pos = segCoords ? interpolateAlongPolyline(segCoords, 0.5) : null;
    return {
      route,
      predictedLat: pos ? pos[0] : (a.lat + b.lat) * 0.5,
      predictedLon: pos ? pos[1] : (a.lon + b.lon) * 0.5,
      progress: 0.5,
      fromStop: a.name,
      toStop: b.name,
    };
  }

  return {
    route,
    predictedLat: null,
    predictedLon: null,
    progress: null,
    fromStop: null,
    toStop: null,
  };
}
