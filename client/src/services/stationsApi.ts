import { decode } from '@msgpack/msgpack';
import type { Station, StationSnapshot } from '../types/station';

type StationTuple = [
  string,        // 0: sr70
  string,        // 1: name
  number,        // 2: lat
  number,        // 3: lon
  number | null, // 4: importance
  number,        // 5: notification
  number,        // 6: reconstruction
];

type StationSnapshotTuple = [
  number,         // 0: fetched_at_ms
  number,         // 1: count
  StationTuple[], // 2: stations
  string | null,  // 3: error
];

function decodeStationTuple(row: StationTuple): Station {
  return {
    sr70: row[0],
    name: row[1],
    lat: row[2],
    lon: row[3],
    importance: row[4],
    notification: row[5],
    reconstruction: row[6],
  };
}

export function decodeStationSnapshot(raw: unknown): StationSnapshot {
  if (!Array.isArray(raw)) {
    throw new Error('Invalid stations MessagePack payload');
  }
  const tuple = raw as StationSnapshotTuple;
  const rows = Array.isArray(tuple[2]) ? tuple[2] : [];
  return {
    fetched_at_ms: tuple[0] ?? Date.now(),
    count: tuple[1] ?? rows.length,
    stations: rows.map(decodeStationTuple),
    error: tuple[3] ?? null,
  };
}

export async function fetchStations(): Promise<StationSnapshot> {
  const res = await fetch('/api/stations');
  if (!res.ok) {
    throw new Error(`Stations HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  return decodeStationSnapshot(decode(new Uint8Array(buf)));
}
