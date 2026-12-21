// Skyline Courier tuning: missions, flight limits and the dawn palette in one place.
// Distances are metres, speeds are knots on the HUD, altitude is feet on the HUD.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'skyline-courier.best';

export const PLANE = {
  stallKnots: 52,
  cruiseKnots: 118,
  maxKnots: 168,
  rotateKnots: 64,
  maxPitch: 0.52,
  maxRoll: 1.05,
  turnRate: 0.62,
  climbRate: 26,
  fuelBurn: 0.42,
  tank: 100,
};

export const MISSIONS = [
  {
    id: 'dawn',
    name: '1 · Dawn Rings',
    brief: 'Thread 8 gold rings over the bay, then land back on the strip.',
    rings: 8,
    ringRadius: 34,
    wind: 0,
    gust: 0,
    sky: ['#2b4a7a', '#7fb2d9', '#f6c177'],
    sun: 0.32,
    fog: '#c8d9e8',
  },
  {
    id: 'canyon',
    name: '2 · Canyon Courier',
    brief: '10 tighter rings, low over the ridge, with a steady crosswind.',
    rings: 10,
    ringRadius: 27,
    wind: 7,
    gust: 2,
    sky: ['#274b73', '#8fc3e8', '#ffe3ae'],
    sun: 0.55,
    fog: '#d7e6ef',
  },
  {
    id: 'storm',
    name: '3 · Storm Return',
    brief: '12 small rings at dusk in gusting wind. Fuel discipline wins.',
    rings: 12,
    ringRadius: 22,
    wind: -10,
    gust: 7,
    sky: ['#1d2b4d', '#5d7fa8', '#e8906f'],
    sun: 0.14,
    fog: '#a9b8cc',
  },
];

export const PALETTE = {
  ink: '#0d1622',
  panel: 'rgba(10, 22, 36, 0.82)',
  panelEdge: 'rgba(150, 210, 255, 0.55)',
  text: '#f2f7fb',
  muted: '#b9cbdd',
  gold: '#ffc94d',
  cyan: '#59e3ff',
  green: '#5ee08a',
  red: '#ff6b5e',
  amber: '#ffb454',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
