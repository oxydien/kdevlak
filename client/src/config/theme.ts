/**
 * Central color palette configuration for "Kde vlak?".
 * Edit these values to customize the UI, map, and train marker colors.
 */
export const THEME = {
  ui: {
    bgPrimary: '#191724',
    bgSurface: '#1f1d2e',
    bgElevated: '#26233a',
    border: '#403d52',
    textPrimary: '#e0def4',
    textSecondary: '#908caa',
    textMuted: '#6e6a86',
    accent: '#f6c177',
    accentSoft: '#ebbcba',
  },
  map: {
    backdrop: '#191724',
    graticule: '#1f1d2e',
    simpleRail: '#6e6a86',
    cityDot: '#26233a',
    cityStroke: '#403d52',
    cityLabel: '#403d52',
    labelText: '#f4f4f5',
    labelStroke: '#0c0d10',
    selectionRing: '#f59e0b',
  },
  trains: {
    express: '#6e62dc',
    fast: '#45c0db',
    regional: '#65de6f',
    other: '#a1a1aa',
    delayModerate: '#d4ac4f',
    delayHeavy: '#eb6f7d',
    nadBus: '#c4a7e7',
    markerStroke: '#0c0d10',
    markerStrokeTracked: '#f59e0b',
  },
  stations: {
    dot: '#71717a',
    majorDot: '#d4d4d8',
    stroke: '#0c0d10',
    reconstruction: '#f97316',
    label: '#a1a1aa',
  },
} as const;

export const THEME_CSS_VARS: Record<string, string> = {
  '--ui-bg-primary': THEME.ui.bgPrimary,
  '--ui-bg-surface': THEME.ui.bgSurface,
  '--ui-bg-elevated': THEME.ui.bgElevated,
  '--ui-border': THEME.ui.border,
  '--ui-text-primary': THEME.ui.textPrimary,
  '--ui-text-secondary': THEME.ui.textSecondary,
  '--ui-text-muted': THEME.ui.textMuted,
  '--ui-accent': THEME.ui.accent,
  '--ui-accent-soft': THEME.ui.accentSoft,
};
