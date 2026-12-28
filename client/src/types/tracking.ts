export interface TrackedStop {
  key: number | null;
  name: string;
  arrival_ms: number | null;
  departure_ms: number | null;
  stand: string | null;
}

export interface TrackedTrainDetail {
  id: string;
  fetched_at_ms: number;
  occupancy: number | null;
  delay_min: number | null;
  delay_message: string | null;
  location: string | null;
  next_station: number | null;
  stops: TrackedStop[];
  remarks: string[];
  error: string | null;
  route_coords: [number, number][][];
}

export interface BoardEntry {
  train_type: string;
  train_number: string;
  line: string | null;
  time_ms: number | null;
  destination: string;
  direction: string[];
  stand: string | null;
  track: string | null;
  carrier: string | null;
  delay_min: number | null;
  delay_message: string | null;
}

export interface StationBoardData {
  sr70: string;
  name: string;
  fetched_at_ms: number;
  departures: BoardEntry[];
  arrivals: BoardEntry[];
  error: string | null;
}

export interface TrainPathSegment {
  from_station: string;
  to_station: string;
  coords: [number, number][]; // [lat, lon]
}

export interface TrainPathData {
  id: string;
  segments: TrainPathSegment[];
  error: string | null;
}
