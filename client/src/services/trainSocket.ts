import { decode, encode } from '@msgpack/msgpack';
import { createStore, onSettled } from 'solid-js';
import type { MapQuality, MapVectorData, RailLayer } from '../types/map';
import type { Station } from '../types/station';
import type {
  BoardEntry,
  StationBoardData,
  TrackedStop,
  TrackedTrainDetail,
  TrainPathData,
  TrainPathSegment,
} from '../types/tracking';
import type { ConnectionState, Train, TrainSnapshot } from '../types/train';
import { decodeStationSnapshot } from './stationsApi';

export interface TrainSocketState {
  status: ConnectionState;
  trains: Train[];
  stations: Station[];
  mapGeometry: MapVectorData | null;
  mapGeometries: Partial<Record<MapQuality, MapVectorData>>;
  timestamp: string;
  fetchedAtMs: number;
  stationsFetchedAtMs: number;
  lastMessageSeq: number;
  error: string | null;
  trackedIds: string[];
  trackedDetails: Record<string, TrackedTrainDetail>;
  stationBoards: Record<string, StationBoardData>;
  trainPaths: Record<string, TrainPathData>;
}

export type WsClientRequest =
  | { type: 'get_trains'; request_id?: string }
  | { type: 'get_stations'; request_id?: string }
  | { type: 'get_map_geometry'; request_id?: string; quality?: MapQuality }
  | {
      type: 'get_train_path';
      request_id?: string;
      id: string;
      train_type: string;
      train_number: string;
    }
  | { type: 'track_train'; id: string; train_type: string; train_number: string }
  | { type: 'untrack_train'; id: string }
  | { type: 'open_station'; sr70: string; name: string }
  | { type: 'close_station'; sr70: string }
  | { type: 'ping'; id?: string };

interface WsServerEnvelope {
  type: string;
  data?: unknown;
}

/** Positional tuple matching `server/src/models.rs` `Train` field order. */
type TrainTuple = [
  string,        // 0: id
  number,        // 1: lat
  number,        // 2: lon
  number,        // 3: x
  number,        // 4: y
  number | null, // 5: azimuth
  string,        // 6: train_type
  string,        // 7: train_number
  string,        // 8: train_name
  string,        // 9: carrier
  string,        // 10: carrier_id
  string,        // 11: origin
  string,        // 12: destination
  string,        // 13: confirmed_station
  string | null, // 14: confirmed_sr70
  string,        // 15: scheduled_dep
  string,        // 16: expected_dep
  string,        // 17: next_station
  string,        // 18: next_station_note
  string,        // 19: next_station_sr70
  string,        // 20: scheduled_arr
  string,        // 21: expected_arr
  number,        // 22: delay_min
  string,        // 23: delay_text
  number,        // 24: flags
  number,        // 25: diversion
];

/** Positional tuple matching `server/src/models.rs` `TrainSnapshot` field order. */
type TrainSnapshotTuple = [
  string,        // 0: timestamp
  number,        // 1: fetched_at_ms
  number,        // 2: count
  TrainTuple[],  // 3: trains
  string | null, // 4: error
];

/** Positional tuple matching `server/src/models.rs` `RailLayer` field order. */
type RailLayerTuple = [
  string,   // 0: color
  number,   // 1: width
  string[], // 2: paths
];

/** Positional tuple matching `server/src/models.rs` `MapVectorData` field order. */
type MapVectorDataTuple = [
  number,           // 0: width
  number,           // 1: height
  number,           // 2: min_lon
  number,           // 3: max_lon
  number,           // 4: min_lat
  number,           // 5: max_lat
  string,           // 6: outline_color
  number,           // 7: outline_stroke
  string[],         // 8: outline_paths
  RailLayerTuple[], // 9: rail_layers
  MapQuality?,      // 10: quality
];

function decodeTrainTuple(row: TrainTuple): Train {
  return {
    id: row[0],
    lat: row[1],
    lon: row[2],
    x: row[3],
    y: row[4],
    azimuth: row[5],
    train_type: row[6],
    train_number: row[7],
    train_name: row[8],
    carrier: row[9],
    carrier_id: row[10],
    origin: row[11],
    destination: row[12],
    confirmed_station: row[13],
    confirmed_sr70: row[14],
    scheduled_dep: row[15],
    expected_dep: row[16],
    next_station: row[17],
    next_station_note: row[18],
    next_station_sr70: row[19],
    scheduled_arr: row[20],
    expected_arr: row[21],
    delay_min: row[22],
    delay_text: row[23],
    flags: row[24],
    diversion: row[25],
  };
}

function decodeTrainSnapshot(raw: unknown): TrainSnapshot {
  if (!Array.isArray(raw)) {
    throw new Error('Expected MessagePack array payload for trains');
  }
  const tuple = raw as TrainSnapshotTuple;
  const rawTrains = Array.isArray(tuple[3]) ? tuple[3] : [];
  return {
    timestamp: tuple[0] ?? '',
    fetched_at_ms: tuple[1] ?? Date.now(),
    count: tuple[2] ?? rawTrains.length,
    trains: rawTrains.map(decodeTrainTuple),
    error: tuple[4] ?? null,
  };
}

function decodeRailLayer(row: RailLayerTuple): RailLayer {
  return {
    color: row[0],
    width: row[1],
    paths: Array.isArray(row[2]) ? row[2] : [],
  };
}

function decodeMapVectorData(raw: unknown): MapVectorData {
  if (!Array.isArray(raw)) {
    throw new Error('Expected MessagePack array payload for map geometry');
  }
  const tuple = raw as MapVectorDataTuple;
  const layers = Array.isArray(tuple[9]) ? tuple[9] : [];
  return {
    width: tuple[0],
    height: tuple[1],
    min_lon: tuple[2],
    max_lon: tuple[3],
    min_lat: tuple[4],
    max_lat: tuple[5],
    outline_color: tuple[6],
    outline_stroke: tuple[7],
    outline_paths: Array.isArray(tuple[8]) ? tuple[8] : [],
    rail_layers: layers.map(decodeRailLayer),
    quality: tuple[10] ?? 'medium',
  };
}

function decodeTrackedDetail(raw: unknown): TrackedTrainDetail {
  const row = raw as [
    string,
    number,
    number | null,
    number | null,
    string | null,
    string | null,
    number | null,
    [number | null, string, number | null, number | null, string | null][],
    string[],
    string | null,
    [number, number][][]?,
  ];
  const stops: TrackedStop[] = Array.isArray(row[7])
    ? row[7].map((s) => ({
        key: s[0],
        name: s[1],
        arrival_ms: s[2],
        departure_ms: s[3],
        stand: s[4],
      }))
    : [];
  return {
    id: row[0],
    fetched_at_ms: row[1],
    occupancy: row[2],
    delay_min: row[3],
    delay_message: row[4],
    location: row[5],
    next_station: row[6],
    stops,
    remarks: Array.isArray(row[8]) ? row[8] : [],
    error: row[9] ?? null,
    route_coords: Array.isArray(row[10]) ? row[10] : [],
  };
}

function decodeBoardEntry(
  row: [
    string,
    string,
    string | null,
    number | null,
    string,
    string[],
    string | null,
    string | null,
    string | null,
    number | null,
    string | null,
  ],
): BoardEntry {
  return {
    train_type: row[0],
    train_number: row[1],
    line: row[2],
    time_ms: row[3],
    destination: row[4],
    direction: Array.isArray(row[5]) ? row[5] : [],
    stand: row[6],
    track: row[7],
    carrier: row[8],
    delay_min: row[9],
    delay_message: row[10],
  };
}

function decodeStationBoard(raw: unknown): StationBoardData {
  const row = raw as [
    string,
    string,
    number,
    Parameters<typeof decodeBoardEntry>[0][],
    Parameters<typeof decodeBoardEntry>[0][],
    string | null,
  ];
  return {
    sr70: row[0],
    name: row[1],
    fetched_at_ms: row[2],
    departures: Array.isArray(row[3]) ? row[3].map(decodeBoardEntry) : [],
    arrivals: Array.isArray(row[4]) ? row[4].map(decodeBoardEntry) : [],
    error: row[5] ?? null,
  };
}

function decodeTrainPath(raw: unknown): TrainPathData {
  const row = raw as [
    string,
    [string, string, [number, number][]][],
    string | null,
  ];
  const segments: TrainPathSegment[] = Array.isArray(row[1])
    ? row[1].map((seg) => ({
        from_station: seg[0],
        to_station: seg[1],
        coords: Array.isArray(seg[2]) ? seg[2] : [],
      }))
    : [];
  return {
    id: row[0],
    segments,
    error: row[2] ?? null,
  };
}

function defaultWsUrl(): string {
  const custom = import.meta.env.VITE_WS_URL as string | undefined;
  if (custom) return custom;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function createTrainSocket(urlAccessor?: () => string) {
  const [state, setState] = createStore<TrainSocketState>({
    status: 'connecting',
    trains: [],
    stations: [],
    mapGeometry: null,
    mapGeometries: {},
    timestamp: '',
    fetchedAtMs: 0,
    stationsFetchedAtMs: 0,
    lastMessageSeq: 0,
    error: null,
    trackedIds: [],
    trackedDetails: {},
    stationBoards: {},
    trainPaths: {},
  });

  let activeWs: WebSocket | null = null;
  const inFlightQualities = new Set<MapQuality>();
  const trackedTrainMeta = new Map<string, { train_type: string; train_number: string }>();
  const openStationMeta = new Map<string, string>();

  const send = (request: WsClientRequest): boolean => {
    if (!activeWs || activeWs.readyState !== WebSocket.OPEN) {
      return false;
    }
    activeWs.send(encode(request));
    return true;
  };

  const requestMapQuality = (quality: MapQuality): void => {
    if (state.mapGeometries[quality] || inFlightQualities.has(quality)) {
      return;
    }
    if (send({ type: 'get_map_geometry', request_id: `map-${quality}`, quality })) {
      inFlightQualities.add(quality);
    }
  };

  onSettled(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      const url = urlAccessor ? urlAccessor() : defaultWsUrl();

      setState((s) => {
        s.status = attempt === 0 ? 'connecting' : 'reconnecting';
      });

      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      activeWs = ws;

      ws.onopen = () => {
        attempt = 0;
        inFlightQualities.clear();
        setState((s) => {
          s.status = 'connected';
          s.error = null;
        });
        requestMapQuality('high');
        for (const [id, meta] of trackedTrainMeta.entries()) {
          send({
            type: 'track_train',
            id,
            train_type: meta.train_type,
            train_number: meta.train_number,
          });
        }
        for (const [sr70, name] of openStationMeta.entries()) {
          send({ type: 'open_station', sr70, name });
        }
      };

      ws.onmessage = (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        try {
          const raw = decode(new Uint8Array(event.data));
          let msgType: string;
          let msgData: unknown;

          // `rmp_serde::to_vec` encodes adjacently-tagged enums as a 2-element array `[type, data]`,
          // while named/JSON encoders use `{ type, data }`.
          if (Array.isArray(raw) && raw.length >= 2 && typeof raw[0] === 'string') {
            msgType = raw[0];
            msgData = raw[1];
          } else if (raw && typeof raw === 'object' && typeof (raw as WsServerEnvelope).type === 'string') {
            msgType = (raw as WsServerEnvelope).type;
            msgData = (raw as WsServerEnvelope).data;
          } else {
            throw new Error('Invalid WebSocket message envelope');
          }

          if (msgType === 'trains') {
            const snapshot = decodeTrainSnapshot(msgData);
            setState((s) => {
              s.trains = snapshot.trains;
              s.timestamp = snapshot.timestamp;
              s.fetchedAtMs = snapshot.fetched_at_ms;
              s.lastMessageSeq += 1;
              s.error = snapshot.error;
            });
          } else if (msgType === 'trains_delta') {
            const delta = msgData as [
              string,
              number,
              TrainTuple[],
              string[],
              string | null,
            ];
            const ts = delta[0] ?? '';
            const fetchedAt = delta[1] ?? Date.now();
            const upsertedRows = Array.isArray(delta[2]) ? delta[2] : [];
            const removedIds = new Set(Array.isArray(delta[3]) ? delta[3] : []);
            const err = delta[4] ?? null;

            const upsertedMap = new Map<string, Train>();
            for (const row of upsertedRows) {
              const decoded = decodeTrainTuple(row);
              upsertedMap.set(decoded.id, decoded);
            }

            setState((s) => {
              const next: Train[] = [];
              for (const existing of s.trains) {
                if (removedIds.has(existing.id)) continue;
                const updated = upsertedMap.get(existing.id);
                if (updated) {
                  next.push(updated);
                  upsertedMap.delete(existing.id);
                } else {
                  next.push(existing);
                }
              }
              for (const added of upsertedMap.values()) {
                next.push(added);
              }
              s.trains = next;
              s.timestamp = ts;
              s.fetchedAtMs = fetchedAt;
              s.lastMessageSeq += 1;
              s.error = err;
            });
          } else if (msgType === 'tracked_train') {
            const detail = decodeTrackedDetail(msgData);
            setState((s) => {
              s.trackedDetails[detail.id] = detail;
            });
          } else if (msgType === 'station_board') {
            const board = decodeStationBoard(msgData);
            setState((s) => {
              s.stationBoards[board.sr70] = board;
            });
          } else if (msgType === 'train_path') {
            const pathData = decodeTrainPath(msgData);
            setState((s) => {
              s.trainPaths[pathData.id] = pathData;
            });
          } else if (msgType === 'stations') {
            const snapshot = decodeStationSnapshot(msgData);
            setState((s) => {
              if (snapshot.stations.length > 0) {
                s.stations = snapshot.stations;
              }
              s.stationsFetchedAtMs = snapshot.fetched_at_ms;
              if (snapshot.error) {
                s.error = snapshot.error;
              }
            });
          } else if (msgType === 'map_geometry') {
            const mapData = decodeMapVectorData(msgData);
            inFlightQualities.delete(mapData.quality);
            setState((s) => {
              s.mapGeometry = mapData;
              s.mapGeometries[mapData.quality] = mapData;
            });
          } else if (msgType === 'error') {
            let requestId: string | null | undefined;
            let message: string | undefined;
            if (Array.isArray(msgData)) {
              requestId = msgData[0] as string | null | undefined;
              message = msgData[1] as string | undefined;
            } else if (msgData && typeof msgData === 'object') {
              const obj = msgData as { request_id?: string | null; message?: string };
              requestId = obj.request_id;
              message = obj.message;
            }
            if (requestId?.startsWith('map-')) {
              // Non-fatal: MapBackground falls back to static SVG assets
              return;
            }
            setState((s) => {
              s.error = message ?? 'WebSocket server error';
            });
          }
        } catch (err) {
          setState((s) => {
            s.error = err instanceof Error ? err.message : 'MessagePack decode failed';
          });
        }
      };

      ws.onerror = () => {
        setState((s) => {
          s.error = 'WebSocket connection error';
        });
      };

      ws.onclose = () => {
        if (activeWs === ws) {
          activeWs = null;
        }
        if (disposed) {
          setState((s) => {
            s.status = 'disconnected';
          });
          return;
        }
        attempt += 1;
        const delayMs = Math.min(1000 * 2 ** (attempt - 1), 10000);
        setState((s) => {
          s.status = 'reconnecting';
        });
        reconnectTimer = setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && ws.readyState !== WebSocket.CLOSED) {
        ws.close();
      }
      if (activeWs === ws) {
        activeWs = null;
      }
    };
  });

  const trackTrain = (train: Train) => {
    trackedTrainMeta.set(train.id, {
      train_type: train.train_type,
      train_number: train.train_number,
    });
    setState((s) => {
      if (!s.trackedIds.includes(train.id)) {
        s.trackedIds.push(train.id);
      }
    });
    send({
      type: 'track_train',
      id: train.id,
      train_type: train.train_type,
      train_number: train.train_number,
    });
  };

  const untrackTrain = (id: string) => {
    trackedTrainMeta.delete(id);
    setState((s) => {
      s.trackedIds = s.trackedIds.filter((tid) => tid !== id);
      delete s.trackedDetails[id];
      delete s.trainPaths[id];
    });
    send({ type: 'untrack_train', id });
  };

  const requestTrainPath = (train: Train) => {
    if (state.trainPaths[train.id]) return;
    send({
      type: 'get_train_path',
      request_id: `path-${train.id}`,
      id: train.id,
      train_type: train.train_type,
      train_number: train.train_number,
    });
  };

  const openStation = (station: Station) => {
    openStationMeta.set(station.sr70, station.name);
    send({ type: 'open_station', sr70: station.sr70, name: station.name });
  };

  const closeStation = (sr70: string) => {
    openStationMeta.delete(sr70);
    send({ type: 'close_station', sr70 });
  };

  return {
    state,
    send,
    requestMapQuality,
    requestTrainPath,
    trackTrain,
    untrackTrain,
    openStation,
    closeStation,
  };
}
