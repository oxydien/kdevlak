export interface Station {
  sr70: string;
  name: string;
  lat: number;
  lon: number;
  importance: number | null;
  notification: number;
  reconstruction: number;
}

export interface StationSnapshot {
  fetched_at_ms: number;
  count: number;
  stations: Station[];
  error: string | null;
}
