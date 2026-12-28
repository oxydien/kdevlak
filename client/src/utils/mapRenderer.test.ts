import { describe, expect, it, vi } from 'vitest';
import { THEME } from '../config/theme';
import type { MapVectorData } from '../types/map';
import { drawMapBackground, getCompiledMapGeometry } from './mapRenderer';

class MockPath2D {
  d: string;
  constructor(d = '') {
    this.d = d;
  }
}

(globalThis as unknown as { Path2D: typeof MockPath2D }).Path2D = MockPath2D;

function makeMockCtx() {
  const strokeStyles: string[] = [];
  const lineWidths: number[] = [];
  const strokedPaths: unknown[] = [];
  let currentStrokeStyle = '';
  let currentLineWidth = 1;

  const ctx = {
    set strokeStyle(v: string) {
      currentStrokeStyle = v;
    },
    get strokeStyle() {
      return currentStrokeStyle;
    },
    set lineWidth(v: number) {
      currentLineWidth = v;
    },
    get lineWidth() {
      return currentLineWidth;
    },
    fillStyle: '',
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '',
    textBaseline: 'alphabetic',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    stroke: vi.fn((path?: unknown) => {
      if (path) {
        strokeStyles.push(currentStrokeStyle);
        lineWidths.push(currentLineWidth);
        strokedPaths.push(path);
      }
    }),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, strokeStyles, lineWidths, strokedPaths };
}

const sampleMap: MapVectorData = {
  width: 2000,
  height: 1200,
  min_lon: 12,
  max_lon: 19,
  min_lat: 48.5,
  max_lat: 51.1,
  outline_color: '#555555',
  outline_stroke: 1.5,
  outline_paths: ['M10 10L100 100'],
  rail_layers: [
    { color: '#9ccfd8', width: 1.4, paths: ['M20 20L200 200'] },
    { color: '#ad71d6', width: 2.6, paths: ['M30 30L300 300'] },
  ],
  quality: 'high',
};

describe('mapRenderer simpleRails', () => {
  it('draws per-layer styles when simpleRails is false and unified style when true', () => {
    const compiled = getCompiledMapGeometry(sampleMap);
    expect(compiled.simpleRailChunks.length).toBeGreaterThan(0);

    const normal = makeMockCtx();
    drawMapBackground({
      ctx: normal.ctx,
      width: 1000,
      height: 600,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      panX: 0,
      panY: 0,
      zoom: 2,
      compiledMap: compiled,
      simpleRails: false,
      onFallbackImageLoad: () => {},
    });
    expect(normal.strokeStyles).toContain('#9ccfd8');
    expect(normal.strokeStyles).toContain('#ad71d6');

    const simple = makeMockCtx();
    drawMapBackground({
      ctx: simple.ctx,
      width: 1000,
      height: 600,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      panX: 0,
      panY: 0,
      zoom: 2,
      compiledMap: compiled,
      simpleRails: true,
      onFallbackImageLoad: () => {},
    });
    expect(simple.strokeStyles).toContain(THEME.map.simpleRail);
    expect(simple.strokeStyles).not.toContain('#9ccfd8');
    expect(simple.strokeStyles).not.toContain('#ad71d6');
    expect(simple.lineWidths.slice(1)).toEqual(
      simple.lineWidths.slice(1).map(() => 1.0),
    );
  });
});
