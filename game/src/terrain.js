// The Marlin Archipelago: a heightfield over a 4000 x 4000 m square, built from
// island bumps and rolling sine noise, with a flattened runway plateau on the main
// island and two more strips on the outer islands. One job: answer "how high is
// the ground here", and build the coloured mesh the renderer draws.

import { WORLD, PALETTE } from './config.js';
import { createRandom, range, gaussian } from './random.js';

// Island bumps: [x, z, radius, height]. The main island sits at the origin and
// carries the home runway; the others carry the island-hop strips.
export const ISLANDS = [
  { x: 0, z: 0, radius: 950, height: 118, name: 'Marlin' },
  { x: -1250, z: 820, radius: 480, height: 62, name: 'Puffin' },
  { x: 1320, z: -920, radius: 560, height: 76, name: 'Kestrel' },
  { x: 950, z: 1150, radius: 360, height: 44, name: 'Tern' },
  { x: -980, z: -1320, radius: 320, height: 38, name: 'Gull' },
];

// Airstrips: [centre x, centre z, heading in radians, length, width, height].
// Heading follows the plane's convention: 0 runs along +z (north). The home
// strip is on Marlin; the hop strips are on Puffin and Kestrel.
export const RUNWAYS = [
  { x: -80, z: 170, heading: 0.12, length: 620, width: 46, height: 14, name: 'Marlin Field' },
  { x: -1250, z: 820, heading: -0.5, length: 420, width: 38, height: 12, name: 'Puffin Strip' },
  { x: 1320, z: -920, heading: 0.9, length: 460, width: 38, height: 12, name: 'Kestrel Strip' },
];

const NOISE_PHASES = (() => {
  const random = createRandom(20261126);
  const phases = [];
  for (let i = 0; i < 6; i += 1) {
    phases.push({
      fx: range(random, 0.0012, 0.0032),
      fz: range(random, 0.0012, 0.0032),
      amp: range(random, 4, 11),
      p: range(random, 0, Math.PI * 2),
    });
  }
  return phases;
})();

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function islandBump(x, z) {
  let h = 0;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d = Math.sqrt(dx * dx + dz * dz) / island.radius;
    if (d >= 1) continue;
    // A rounded dome with a flattened top so strips and rings sit on real ground.
    const dome = Math.cos(d * Math.PI * 0.5);
    h += island.height * dome * dome;
  }
  return h;
}

function rollingNoise(x, z) {
  let n = 0;
  for (const p of NOISE_PHASES) {
    n += p.amp * Math.sin(x * p.fx + z * p.fz + p.p);
  }
  return n;
}

// Distance from (x, z) to a runway's centre line, in the strip's own frame.
// A strip's heading uses the same convention as the plane's: heading 0 runs
// along +z (north), forward = (sin h, cos h), right = (cos h, -sin h). The
// first version used the transposed axes, which laid every strip 90 degrees
// off the approach the plane actually flies.
function stripDistance(x, z, runway) {
  const dx = x - runway.x;
  const dz = z - runway.z;
  const cos = Math.cos(runway.heading);
  const sin = Math.sin(runway.heading);
  const along = dx * sin + dz * cos;
  const across = dx * cos - dz * sin;
  return { along, across };
}

/**
 * Ground height in metres at (x, z). The sea floor sits below y = 0; islands rise
 * above it; each runway is a flat plateau blended into the island it sits on.
 */
export function heightAt(x, z) {
  const base = islandBump(x, z) + rollingNoise(x, z) * smoothstep(0, 40, islandBump(x, z));
  let h = base - 14;
  for (const runway of RUNWAYS) {
    const { along, across } = stripDistance(x, z, runway);
    const halfLen = runway.length / 2;
    const halfWid = runway.width / 2;
    // The flat shelf runs well past both strip ends so the approach corridor
    // is graded ground, not a cliff: a strip ringed by 80 m hills is a trap
    // no pilot can land on, and the land shot proved it.
    const inAlong = 1 - smoothstep(halfLen, halfLen + 350, Math.abs(along));
    const inAcross = 1 - smoothstep(halfWid, halfWid + 120, Math.abs(across));
    const weight = inAlong * inAcross;
    if (weight > 0) h = h * (1 - weight) + runway.height * weight;
  }
  return h;
}

/** True when (x, z) is over a runway strip (wheels-down zone). */
export function runwayAt(x, z) {
  for (const runway of RUNWAYS) {
    const { along, across } = stripDistance(x, z, runway);
    if (Math.abs(along) <= runway.length / 2 && Math.abs(across) <= runway.width / 2) {
      return runway;
    }
  }
  return null;
}

function colourFor(x, z, h, slope) {
  if (h < 1.5) return PALETTE.sand;
  if (h < 3) {
    // Wet sand band where the island meets the sea.
    const t = (h - 1.5) / 1.5;
    return [
      PALETTE.sand[0] + (PALETTE.grass[0] - PALETTE.sand[0]) * t,
      PALETTE.sand[1] + (PALETTE.grass[1] - PALETTE.sand[1]) * t,
      PALETTE.sand[2] + (PALETTE.grass[2] - PALETTE.sand[2]) * t,
    ];
  }
  if (slope > 0.55) return PALETTE.rock;
  if (h > 96) return PALETTE.snow;
  if (h > 58) return PALETTE.rock;
  if (h > 34) {
    // Forested slopes: dither between grass and forest with a cheap hash.
    const hash = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    return hash > 0.45 ? PALETTE.forest : PALETTE.grass;
  }
  return PALETTE.grass;
}

/**
 * Build the terrain mesh: positions, normals and per-vertex colours for a grid
 * of WORLD.terrainGrid x WORLD.terrainGrid quads, plus the index list. The grid
 * is generated once, at boot, from a fixed seed — the world never changes.
 */
export function buildTerrainMesh() {
  const n = WORLD.terrainGrid;
  const half = WORLD.halfSize;
  const step = (half * 2) / n;
  const positions = [];
  const normals = [];
  const colours = [];
  const heights = [];

  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = -half + i * step;
      const z = -half + j * step;
      const h = heightAt(x, z);
      heights.push(h);
      positions.push(x, h, z);
    }
  }

  const indexAt = (i, j) => j * (n + 1) + i;
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = -half + i * step;
      const z = -half + j * step;
      const h = heights[indexAt(i, j)];
      const hx = heights[indexAt(Math.min(i + 1, n), j)] - heights[indexAt(Math.max(i - 1, 0), j)];
      const hz = heights[indexAt(i, Math.min(j + 1, n))] - heights[indexAt(i, Math.max(j - 1, 0))];
      const slope = Math.sqrt(hx * hx + hz * hz) / (2 * step);
      // Normal from the heightfield gradient.
      const nx = -hx / (2 * step);
      const nz = -hz / (2 * step);
      const len = Math.sqrt(nx * nx + 1 + nz * nz);
      normals.push(nx / len, 1 / len, nz / len);
      const c = colourFor(x, z, h, slope);
      // A whisper of variation so big grass fields do not read as flat paint.
      const jitter = 1 + (gaussian(createRandom(i * 131 + j * 17 + 5)) * 0.04);
      colours.push(c[0] * jitter, c[1] * jitter, c[2] * jitter);
    }
  }

  const indices = [];
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = indexAt(i, j);
      const b = indexAt(i + 1, j);
      const c = indexAt(i, j + 1);
      const d = indexAt(i + 1, j + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, normals, colours, indices };
}

/**
 * Build the runway meshes: one dark asphalt slab per strip, slightly above the
 * plateau, with a white centreline, threshold bars and edge lights.
 */
export function buildRunwayMeshes() {
  const meshes = [];
  for (const runway of RUNWAYS) {
    const cos = Math.cos(runway.heading);
    const sin = Math.sin(runway.heading);
    const halfLen = runway.length / 2;
    const halfWid = runway.width / 2;
    const y = runway.height + 0.18;
    // Same frame as stripDistance: along = (sin h, cos h), across = (cos h, -sin h).
    const corner = (along, across) => [
      runway.x + along * sin + across * cos,
      y,
      runway.z + along * cos - across * sin,
    ];
    const slab = {
      positions: [
        ...corner(-halfLen, -halfWid), ...corner(-halfLen, halfWid),
        ...corner(halfLen, halfWid), ...corner(-halfLen, -halfWid),
        ...corner(halfLen, halfWid), ...corner(halfLen, -halfWid),
      ],
      normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      colours: [...PALETTE.runway, ...PALETTE.runway, ...PALETTE.runway,
        ...PALETTE.runway, ...PALETTE.runway, ...PALETTE.runway],
      indices: [0, 1, 2, 3, 4, 5],
    };
    // Centreline dashes, a finger above the slab: coplanar markings z-fight
    // with the asphalt and vanish.
    const markY = runway.height + 0.26;
    const markCorner = (along, across) => [
      runway.x + along * sin + across * cos,
      markY,
      runway.z + along * cos - across * sin,
    ];
    const dashes = [];
    const dashLen = 18;
    const gap = 14;
    for (let d = -halfLen + 30; d < halfLen - 30; d += dashLen + gap) {
      const a = markCorner(d, -2.2);
      const b = markCorner(d, 2.2);
      const c = markCorner(Math.min(d + dashLen, halfLen - 24), 2.2);
      const e = markCorner(d, -2.2);
      const f = markCorner(Math.min(d + dashLen, halfLen - 24), 2.2);
      const g = markCorner(Math.min(d + dashLen, halfLen - 24), -2.2);
      dashes.push(...a, ...b, ...c, ...e, ...f, ...g);
    }
    const dashCount = dashes.length / 3;
    const markings = {
      positions: dashes,
      normals: new Array(dashCount * 3).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)),
      colours: new Array(dashCount).fill(0).flatMap(() => PALETTE.runwayMark),
      indices: Array.from({ length: dashCount }, (_, k) => k),
    };
    meshes.push({ slab, markings, runway });
  }
  return meshes;
}
