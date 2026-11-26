// Every tuning number and colour for Skyline Courier, in one place.
// The world is metres: the sea is y = 0, the main island rises to about 120 m,
// and the whole archipelago fits in a 4000 x 4000 m square. The renderer draws
// a 1280 x 720 logical frame and scales it to the window, so no rule below
// depends on the screen size.

export const WORLD = {
  halfSize: 2000,
  waterLevel: 0,
  terrainGrid: 96,
  // Fog starts to bite past this distance so far islands melt into the haze.
  fogNear: 700,
  fogFar: 3400,
};

export const PLANE = {
  // Flight envelope, arcade-tuned: forgiving, but throttle and turn discipline pay.
  minSpeed: 26,
  maxSpeed: 92,
  cruiseSpeed: 55,
  accel: 14,
  drag: 0.12,
  climbRate: 16,
  sinkRate: 9,
  rollRate: 1.9,
  pitchRate: 1.1,
  turnRate: 0.55,
  stallSpeed: 30,
  // A landing counts when the wheels touch the strip this gently.
  landingSpeedMax: 34,
  landingSinkMax: 5.5,
  crashSink: 9,
  fuelBurn: 0.55,
  fuelBurnFullThrottle: 1.15,
};

export const CAMERA = {
  distance: 17,
  height: 6.5,
  lookAhead: 26,
  smooth: 0.12,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SCORE = {
  ring: 100,
  ringTimeBonus: 25,
  landing: 250,
  softLandingBonus: 150,
  missionComplete: 500,
  damagePerScrape: 18,
  damagePerHardLanding: 22,
};

export const PALETTE = {
  skyTop: [0.22, 0.45, 0.78],
  skyHorizon: [0.78, 0.88, 0.96],
  sun: [1.0, 0.92, 0.72],
  sea: [0.1, 0.42, 0.62],
  seaDeep: [0.04, 0.26, 0.48],
  sand: [0.87, 0.8, 0.6],
  grass: [0.32, 0.55, 0.26],
  forest: [0.16, 0.38, 0.18],
  rock: [0.48, 0.46, 0.44],
  snow: [0.93, 0.94, 0.96],
  runway: [0.26, 0.27, 0.3],
  runwayMark: [0.95, 0.95, 0.9],
  ringNext: [1.0, 0.78, 0.15],
  ringDone: [0.45, 0.75, 0.45],
  ringLater: [0.95, 0.95, 0.95],
  planeCream: [0.96, 0.9, 0.76],
  planeTeal: [0.1, 0.55, 0.58],
  planeRed: [0.85, 0.25, 0.2],
  planeDark: [0.2, 0.22, 0.26],
  hudText: '#eef4f8',
  hudAmber: '#ffc857',
  hudGreen: '#7ee787',
  hudRed: '#ff6b5e',
  hudPanel: 'rgba(8, 18, 30, 0.62)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'skyline-courier.best';
