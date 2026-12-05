import { decode } from '@msgpack/msgpack';
import { createStore, onSettled } from 'solid-js';
import type { ConnectionState, Train, TrainSnapshot } from '../types/train';

export interface TrainSocketState {
  status: ConnectionState;
  trains: Train[];
  timestamp: string;
  fetchedAtMs: number;
  lastMessageSeq: number;
  error: string | null;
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

function decodeSnapshot(raw: unknown): TrainSnapshot {
  if (!Array.isArray(raw)) {
    throw new Error('Expected MessagePack array payload');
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

function defaultWsUrl(): string {
  const custom = import.meta.env.VITE_WS_URL as string | undefined;
  if (custom) return custom;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/trains`;
}

export function createTrainSocket(urlAccessor?: () => string) {
  const [state, setState] = createStore<TrainSocketState>({
    status: 'connecting',
    trains: [],
    timestamp: '',
    fetchedAtMs: 0,
    lastMessageSeq: 0,
    error: null,
  });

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

      ws.onopen = () => {
        attempt = 0;
        setState((s) => {
          s.status = 'connected';
          s.error = null;
        });
      };

      ws.onmessage = (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        try {
          const snapshot = decodeSnapshot(decode(new Uint8Array(event.data)));
          setState((s) => {
            s.trains = snapshot.trains;
            s.timestamp = snapshot.timestamp;
            s.fetchedAtMs = snapshot.fetched_at_ms;
            s.lastMessageSeq += 1;
            s.error = snapshot.error;
          });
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
    };
  });

  return state;
}
