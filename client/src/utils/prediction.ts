import type { Station } from '../types/station';
import type { TrackedTrainDetail } from '../types/tracking';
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

export function predictTrainPosition(
  train: Train,
  detail: TrackedTrainDetail | undefined,
  stationLookup: Map<string, Station>,
  nowMs: number,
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

  // 1. Try time-based interpolation along route stops adjusted by delay
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const startMs = (a.departure_ms ?? a.arrival_ms);
    const endMs = (b.arrival_ms ?? b.departure_ms);
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    const adjStart = startMs + delayMs;
    const adjEnd = endMs + delayMs;
    if (nowMs >= adjStart && nowMs <= adjEnd) {
      const t = Math.max(0, Math.min(1, (nowMs - adjStart) / (adjEnd - adjStart)));
      return {
        route,
        predictedLat: a.lat + (b.lat - a.lat) * t,
        predictedLon: a.lon + (b.lon - a.lon) * t,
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
    return {
      route,
      predictedLat: (a.lat + b.lat) * 0.5,
      predictedLon: (a.lon + b.lon) * 0.5,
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
