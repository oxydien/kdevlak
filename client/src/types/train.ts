import { THEME } from '../config/theme';

export interface Train {
  id: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  azimuth: number | null;
  train_type: string;
  train_number: string;
  train_name: string;
  carrier: string;
  carrier_id: string;
  origin: string;
  destination: string;
  confirmed_station: string;
  confirmed_sr70: string | null;
  scheduled_dep: string;
  expected_dep: string;
  next_station: string;
  next_station_note: string;
  next_station_sr70: string;
  scheduled_arr: string;
  expected_arr: string;
  delay_min: number;
  delay_text: string;
  /** 0 = normal train, 1 = NAD (substitute bus service) */
  flags: number;
  /** 0 = normal route, >0 = diverted/rerouted */
  diversion: number;
}

export interface TrainSnapshot {
  timestamp: string;
  fetched_at_ms: number;
  count: number;
  trains: Train[];
  error: string | null;
}

export type ConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export type TrainFilter =
  | 'all'
  | 'express'
  | 'fast'
  | 'regional'
  | 'delayed'
  | 'special';

export type TrainCategory = 'express' | 'fast' | 'regional' | 'other';

const EXPRESS_TYPES = new Set(['EC', 'IC', 'SC', 'EN', 'Ex', 'rj', 'RJ', 'LE', 'AEx', 'TLX']);
const FAST_TYPES = new Set(['R', 'Rx', 'Sp']);
const REGIONAL_TYPES = new Set(['Os', 'MOs', 'TL']);

export function getTrainCategory(trainType: string): TrainCategory {
  if (EXPRESS_TYPES.has(trainType)) return 'express';
  if (FAST_TYPES.has(trainType)) return 'fast';
  if (REGIONAL_TYPES.has(trainType)) return 'regional';
  return 'other';
}

export function getTrainColor(train: Train): string {
  if (train.flags === 1) return THEME.trains.nadBus;
  if (train.delay_min >= 15) return THEME.trains.delayHeavy;
  if (train.delay_min >= 5) return THEME.trains.delayModerate;

  switch (getTrainCategory(train.train_type)) {
    case 'express':
      return THEME.trains.express;
    case 'fast':
      return THEME.trains.fast;
    case 'regional':
      return THEME.trains.regional;
    default:
      return THEME.trains.other;
  }
}

export function formatTrainTitle(train: Train): string {
  const base = `${train.train_type} ${train.train_number}`.trim();
  return train.train_name ? `${base} ${train.train_name}` : base;
}
