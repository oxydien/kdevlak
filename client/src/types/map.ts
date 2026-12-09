export type MapQuality = 'low' | 'medium' | 'high';

export interface RailLayer {
  color: string;
  width: number;
  paths: string[];
}

export interface MapVectorData {
  width: number;
  height: number;
  min_lon: number;
  max_lon: number;
  min_lat: number;
  max_lat: number;
  outline_color: string;
  outline_stroke: number;
  outline_paths: string[];
  rail_layers: RailLayer[];
  quality: MapQuality;
}
