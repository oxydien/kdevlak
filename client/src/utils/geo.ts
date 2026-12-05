/**
 * Geographic bounds and projection helpers for the Czech Republic (WGS84).
 *
 * Uses a cosine-corrected equirectangular projection centered at 49.8° N,
 * which preserves Czech Republic proportions accurately (~1.734 aspect ratio)
 * and maps directly onto a 1040 x 600 SVG coordinate space.
 */
export const CZ_BOUNDS = {
  minLon: 12.05,
  maxLon: 18.9,
  minLat: 48.52,
  maxLat: 51.08,
} as const;

export const MAP_WIDTH = 1040;
export const MAP_HEIGHT = 600;

export interface ProjectedPoint {
  x: number;
  y: number;
}

export function projectLonLat(lon: number, lat: number): ProjectedPoint {
  const nx = (lon - CZ_BOUNDS.minLon) / (CZ_BOUNDS.maxLon - CZ_BOUNDS.minLon);
  const ny = (CZ_BOUNDS.maxLat - lat) / (CZ_BOUNDS.maxLat - CZ_BOUNDS.minLat);
  return {
    x: nx * MAP_WIDTH,
    y: ny * MAP_HEIGHT,
  };
}

export interface CityMarker {
  name: string;
  lat: number;
  lon: number;
  major?: boolean;
}

export const MAJOR_CITIES: CityMarker[] = [
  { name: 'Praha', lat: 50.0755, lon: 14.4378, major: true },
  { name: 'Brno', lat: 49.1951, lon: 16.6068, major: true },
  { name: 'Ostrava', lat: 49.8209, lon: 18.2625, major: true },
  { name: 'Plzeň', lat: 49.7384, lon: 13.3736, major: true },
  { name: 'Č. Budějovice', lat: 48.9745, lon: 14.4743 },
  { name: 'Olomouc', lat: 49.5938, lon: 17.2509 },
  { name: 'Ústí n. L.', lat: 50.6607, lon: 14.0323 },
  { name: 'Hradec Králové', lat: 50.2104, lon: 15.8252 },
  { name: 'Pardubice', lat: 50.0343, lon: 15.7812 },
  { name: 'Liberec', lat: 50.7663, lon: 15.0543 },
  { name: 'Zlín', lat: 49.2265, lon: 17.6667 },
  { name: 'Jihlava', lat: 49.3961, lon: 15.5912 },
  { name: 'Karlovy Vary', lat: 50.2319, lon: 12.8712 },
];

export const MINOR_CITIES: CityMarker[] = [
  { name: 'Přerov', lat: 49.4554, lon: 17.4509 },
  { name: 'Hranice na Moravě', lat: 49.548, lon: 17.7347 },
  { name: 'Příbram', lat: 49.6899, lon: 14.0104 },
  { name: 'Tábor', lat: 49.4144, lon: 14.6578 },
  { name: 'Kolín', lat: 50.0281, lon: 15.2006 },
  { name: 'Mladá Boleslav', lat: 50.4114, lon: 14.9032 },
  { name: 'Cheb', lat: 50.0796, lon: 12.3739 },
  { name: 'Znojmo', lat: 48.8555, lon: 16.0488 },
  { name: 'Šumperk', lat: 49.9653, lon: 16.9706 },
  { name: 'Vsetín', lat: 49.3387, lon: 17.9962 },
  { name: 'Trutnov', lat: 50.561, lon: 15.9127 },
  { name: 'Kladno', lat: 50.1473, lon: 14.1029 },
  { name: 'Děčín', lat: 50.7821, lon: 14.2148 },
  { name: 'Břeclav', lat: 48.759, lon: 16.882 },
  { name: 'Jindřichův Hradec', lat: 49.144, lon: 15.003 },
];
