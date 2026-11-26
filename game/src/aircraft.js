// The Kestrel-9 courier plane: its triangle model and its arcade flight model.
// One file, two jobs that belong together: what the plane looks like, and how it
// flies. The model is built from boxes and wedges in plain arrays, no assets.

import { PLANE, SCORE } from './config.js';
import { heightAt, runwayAt } from './terrain.js';

export const PLANE_NAME = 'Kestrel-9';

// The flight state: metres, radians, metres per second.
export function createPlane(x, y, z, heading) {
  return {
    x, y, z,
    heading,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    damage: 0,
    propeller: 0,
    landed: false,
    crashed: false,
    crashReason: '',
    verticalSpeed: 0,
    groundSpeed: 0,
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * One fixed-step of flight. `ctrl` carries the pilot's hands: pitch -1..1 (up
 * positive), roll -1..1 (right positive), rudder -1..1, throttle 0..1, and the
 * wind vector for this step. Returns an event string: '' | 'stall' | 'scrape' |
 * 'crash-terrain' | 'crash-water' | 'landed' | 'fuel-empty'.
 */
export function stepPlane(plane, ctrl, dt) {
  if (plane.crashed || plane.landed) return '';
  // Height before this step moves the plane: ground contact only counts when
  // the plane ARRIVES at the ground from the air, so a parked plane rolling
  // down the runway never "lands" again on every step.
  const prevY = plane.y;

  // Throttle: the engine spools toward the lever, never instantly.
  plane.throttle += clamp(ctrl.throttle - plane.throttle, -dt * 0.8, dt * 0.5);
  const targetSpeed = plane.throttle * PLANE.maxSpeed;
  plane.speed += (targetSpeed - plane.speed) * (1 - Math.exp(-dt * (0.35 + PLANE.drag)));
  plane.speed = Math.max(0, plane.speed);

  // Roll banks the plane; bank turns the heading; pitch sets the climb.
  plane.roll += (ctrl.roll * 0.9 - plane.roll) * Math.min(1, dt * PLANE.rollRate * 2.2);
  plane.roll = clamp(plane.roll, -1.15, 1.15);
  plane.pitch += (ctrl.pitch * 0.55 - plane.pitch) * Math.min(1, dt * PLANE.pitchRate * 2.4);
  plane.pitch = clamp(plane.pitch, -0.6, 0.6);
  // Bank right (roll positive) turns the nose toward the pilot's right, which
  // is +heading in this frame: forward = (sin h, 0, cos h) swings toward +x.
  plane.heading += plane.roll * PLANE.turnRate * (plane.speed / PLANE.cruiseSpeed) * dt;
  plane.heading += ctrl.rudder * 0.25 * dt;

  // Lift: climb with pitch while the wing has airspeed; sink when it does not.
  const lift = plane.speed >= PLANE.stallSpeed
    ? Math.sin(plane.pitch) * plane.speed
    : Math.sin(plane.pitch) * plane.speed - (PLANE.stallSpeed - plane.speed) * 0.35;
  const climb = clamp(lift, -PLANE.sinkRate - 6, PLANE.climbRate);
  plane.verticalSpeed = climb;

  const forward = plane.speed * Math.cos(plane.pitch);
  plane.x += Math.sin(plane.heading) * forward * dt + (ctrl.windX || 0) * dt;
  plane.z += Math.cos(plane.heading) * forward * dt + (ctrl.windZ || 0) * dt;
  plane.y += climb * dt;
  plane.groundSpeed = forward;
  plane.propeller += dt * (4 + plane.throttle * 26);

  // Fuel: thirsty at full throttle, free in a glide.
  plane.fuel = Math.max(0, plane.fuel - dt * (PLANE.fuelBurn + plane.throttle * PLANE.fuelBurnFullThrottle) * 0.28);
  if (plane.fuel <= 0 && plane.throttle > 0) {
    plane.throttle = 0;
    return 'fuel-empty';
  }

  // Stall warning: the nose drops and the wing stops answering.
  const stalling = plane.speed < PLANE.stallSpeed && plane.y > heightAt(plane.x, plane.z) + 6;

  // Ground and water: only a plane that was airborne a moment ago can touch
  // down, scrape or ditch. A parked plane just sits on its wheels.
  const ground = heightAt(plane.x, plane.z);
  const strip = runwayAt(plane.x, plane.z);
  const touching = plane.y <= ground + 1.6 && prevY > ground + 1.65;
  if (touching) {
    if (strip && Math.abs(plane.verticalSpeed) <= PLANE.landingSinkMax
      && plane.speed <= PLANE.landingSpeedMax && Math.abs(plane.roll) < 0.35
      && Math.abs(plane.pitch) < 0.3) {
      plane.y = ground + 1.6;
      plane.landed = true;
      plane.speed *= 0.94;
      return 'landed';
    }
    if (ground <= 0.5 && plane.y <= 0.8) {
      plane.crashed = true;
      plane.crashReason = 'ditched in the sea';
      return 'crash-water';
    }
    if (Math.abs(plane.verticalSpeed) > PLANE.crashSink || plane.speed > 40) {
      plane.crashed = true;
      plane.crashReason = 'hit the hillside';
      return 'crash-terrain';
    }
    // A hard scrape: bounce off with damage instead of exploding.
    plane.y = ground + 1.6;
    plane.damage = Math.min(100, plane.damage + SCORE.damagePerScrape);
    plane.speed *= 0.6;
    plane.pitch = 0.25;
    return 'scrape';
  }
  if (plane.damage >= 100) {
    plane.crashed = true;
    plane.crashReason = 'airframe gave out';
    return 'crash-terrain';
  }
  return stalling ? 'stall' : '';
}

// ---------------------------------------------------------------------------
// The model. A box is pushed as 12 triangles with a flat colour per face;
// wedges taper toward the nose or tail. Everything is in the plane's own frame:
// +z forward, +y up, origin at the centre of the fuselage.

function pushBox(out, cx, cy, cz, sx, sy, sz, colour, taperFront = 0, taperBack = 0) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  // Front and back faces shrink toward taperFront / taperBack (0 = full size).
  const fx = hx * (1 - taperFront);
  const fy = hy * (1 - taperFront);
  const bx = hx * (1 - taperBack);
  const by = hy * (1 - taperBack);
  const f = [
    [cx - fx, cy - fy, cz + hz], [cx + fx, cy - fy, cz + hz],
    [cx + fx, cy + fy, cz + hz], [cx - fx, cy + fy, cz + hz],
  ];
  const b = [
    [cx - bx, cy - by, cz - hz], [cx + bx, cy - by, cz - hz],
    [cx + bx, cy + by, cz - hz], [cx - bx, cy + by, cz - hz],
  ];
  const faces = [
    [f[0], f[1], f[2], f[0], f[2], f[3]], // nose
    [b[1], b[0], b[3], b[1], b[3], b[2]], // tail
    [f[3], f[2], b[2], f[3], b[2], b[3]], // top
    [b[0], b[1], f[1], b[0], f[1], f[0]], // belly
    [f[1], b[1], b[2], f[1], b[2], f[2]], // right
    [b[0], f[0], f[3], b[0], f[3], b[3]], // left
  ];
  for (const face of faces) {
    for (const v of face) out.positions.push(v[0], v[1], v[2]);
    // Flat shading: one normal per face, from the first triangle.
    const ux = face[1][0] - face[0][0];
    const uy = face[1][1] - face[0][1];
    const uz = face[1][2] - face[0][2];
    const vx = face[2][0] - face[0][0];
    const vy = face[2][1] - face[0][1];
    const vz = face[2][2] - face[0][2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (let i = 0; i < 6; i += 1) {
      out.normals.push(nx, ny, nz);
      out.colours.push(colour[0], colour[1], colour[2]);
    }
  }
}

/**
 * The airframe mesh (everything but the propeller, which spins on its own).
 * Returns { positions, normals, colours, indices } with indices 0..n-1 in order.
 */
export function buildPlaneMesh() {
  const out = { positions: [], normals: [], colours: [] };
  const cream = [0.96, 0.9, 0.76];
  const teal = [0.1, 0.55, 0.58];
  const red = [0.85, 0.25, 0.2];
  const dark = [0.2, 0.22, 0.26];
  // Fuselage: tapered nose, fat belly, slim tail.
  pushBox(out, 0, 0, 0.4, 1.5, 1.5, 4.6, cream, 0.55, 0.72);
  // Cabin hump with a dark glass canopy.
  pushBox(out, 0, 0.75, 0.9, 1.1, 0.75, 1.7, cream, 0.35, 0.5);
  pushBox(out, 0, 0.95, 1.15, 0.95, 0.4, 1.1, dark, 0.4, 0.55);
  // Red cheatline along the fuselage.
  pushBox(out, 0, -0.15, 0.4, 1.54, 0.22, 4.4, red, 0.55, 0.72);
  // Main wing, slightly swept, and the tailplane.
  pushBox(out, 0, -0.1, 0.1, 11.5, 0.28, 1.7, teal, 0, 0);
  pushBox(out, 0, 0.15, -2.1, 3.6, 0.22, 1.0, teal, 0, 0);
  // Tail fin.
  pushBox(out, 0, 0.85, -2.15, 0.24, 1.5, 1.1, red, 0, 0.35);
  // Wingtip navigation lights: green right, red left.
  pushBox(out, 5.7, -0.1, 0.1, 0.3, 0.3, 0.5, [0.2, 0.9, 0.3], 0, 0);
  pushBox(out, -5.7, -0.1, 0.1, 0.3, 0.3, 0.5, red, 0, 0);
  // Fixed gear: two struts and wheels, so a landing reads as a landing.
  pushBox(out, 0.55, -1.0, 1.2, 0.16, 0.7, 0.16, dark, 0, 0);
  pushBox(out, -0.55, -1.0, 1.2, 0.16, 0.7, 0.16, dark, 0, 0);
  pushBox(out, 0.55, -1.35, 1.2, 0.34, 0.34, 0.5, dark, 0, 0);
  pushBox(out, -0.55, -1.35, 1.2, 0.34, 0.34, 0.5, dark, 0, 0);
  const count = out.positions.length / 3;
  out.indices = Array.from({ length: count }, (_, i) => i);
  return out;
}

/** The propeller: two blades on a hub, spun by its own rotation matrix. */
export function buildPropellerMesh() {
  const out = { positions: [], normals: [], colours: [] };
  const dark = [0.16, 0.17, 0.2];
  const yellow = [0.98, 0.82, 0.25];
  pushBox(out, 0, 0, 0, 0.3, 0.3, 0.5, dark, 0, 0);
  pushBox(out, 0, 1.25, 0.05, 0.28, 2.2, 0.1, dark, 0, 0);
  pushBox(out, 0, -1.25, 0.05, 0.28, 2.2, 0.1, dark, 0, 0);
  pushBox(out, 0, 2.3, 0.05, 0.26, 0.28, 0.1, yellow, 0, 0);
  pushBox(out, 0, -2.3, 0.05, 0.26, 0.28, 0.1, yellow, 0, 0);
  const count = out.positions.length / 3;
  out.indices = Array.from({ length: count }, (_, i) => i);
  return out;
}
