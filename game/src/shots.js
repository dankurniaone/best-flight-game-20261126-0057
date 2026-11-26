// The screenshot scenes behind ?shot=cover|play|land|title. Each one plays the
// real rules forward from a fresh sortie for a fixed number of steps, steered
// by a simple autopilot that points the nose at the next objective, so every
// frame is what a short game really looks like and the same seed always gives
// the same frame. The autopilot is deliberately gentle: it flies like a careful
// pilot, not a perfect one.

import { STEP } from './config.js';
import { stepPlane } from './aircraft.js';
import { missionNextTarget } from './missions.js';
import { ringPassed } from './rings.js';

const SAMPLE = STEP;

/** Steer toward a point: roll into the heading error, pitch toward the height. */
export function autopilot(plane, target) {
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const wantedHeading = Math.atan2(dx, dz);
  let headingError = wantedHeading - plane.heading;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;
  const roll = Math.max(-1, Math.min(1, headingError * 1.6));
  const dy = target.y - plane.y;
  const pitch = Math.max(-0.7, Math.min(0.7, dy * 0.006));
  const dist = Math.sqrt(dx * dx + dz * dz);
  // Ease off on final: a landing approach is flown slow and level.
  const throttle = target.kind === 'strip' ? (dist < 500 ? 0.38 : 0.55) : (dist < 120 ? 0.45 : 0.72);
  return { pitch, roll, rudder: 0, throttle, windX: 0, windZ: 0 };
}

/**
 * Fly `seconds` of the sortie with the autopilot, applying the mission's own
 * ring and landing rules as it goes. Returns the events the flight produced.
 */
export function flyAutopilot(world, seconds, targetOverride) {
  const { plane, mission } = world;
  const steps = Math.round(seconds / SAMPLE);
  const events = [];
  for (let i = 0; i < steps; i += 1) {
    const prevX = plane.x;
    const prevY = plane.y;
    const prevZ = plane.z;
    // A targetOverride (e.g. a strip for a landing shot) replaces the
    // mission's own next target without changing the mission itself.
    const target = targetOverride || missionNextTarget(mission);
    const ctrl = autopilot(plane, target);
    // The storm mission's wind pushes sideways; the autopilot holds the line.
    if (mission.def.wind > 0) {
      ctrl.windX = Math.sin(mission.time * 0.7) * mission.def.wind * 0.4;
      ctrl.windZ = Math.cos(mission.time * 0.5) * mission.def.wind * 0.3;
    }
    const event = stepPlane(plane, ctrl, SAMPLE);
    mission.time += SAMPLE;
    if (mission.ringIndex < mission.rings.length) {
      const ring = mission.rings[mission.ringIndex];
      if (ringPassed(ring, plane, prevX, prevY, prevZ)) {
        ring.passed = true;
        mission.ringIndex += 1;
        mission.ringsPassed += 1;
        mission.score += 100;
        events.push('ring');
      }
    }
    if (event === 'landed') {
      events.push('landed');
      break;
    }
    if (event === 'crash-terrain' || event === 'crash-water') {
      events.push(event);
      break;
    }
  }
  return events;
}

/**
 * Stage the named scene on a fresh world and return the screen to draw over it.
 * cover: mid-flight on the ring course, a hoop ahead and the runway below.
 * play: thirty seconds in, rings banked, score on the board.
 * land: final approach to Marlin Field, gear down, strip ahead.
 * title: the menu over a slow orbit of the islands.
 */
export function stageShot(name, world) {
  const { plane, mission } = world;
  if (name === 'land') {
    // Put the Kestrel on final: 300 m out, 55 m up, lined up with the strip,
    // slow enough to read as an approach rather than a dive.
    const home = { x: -80, z: 170, heading: 0.12, height: 14 };
    const back = 300;
    plane.x = home.x - Math.sin(home.heading) * back;
    plane.z = home.z - Math.cos(home.heading) * back;
    plane.y = home.height + 55;
    plane.heading = home.heading;
    plane.speed = 32;
    plane.throttle = 0.38;
    plane.fuel = 61;
    // Fly at the strip itself, not at the mission's next ring.
    flyAutopilot(world, 8, { kind: 'strip', x: home.x, y: home.height + 10, z: home.z, heading: home.heading });
    return { screen: 'play' };
  }
  if (name === 'play') {
    plane.throttle = 0.72;
    flyAutopilot(world, 30);
    return { screen: 'play' };
  }
  if (name === 'title') {
    return { screen: 'title' };
  }
  // cover
  plane.throttle = 0.72;
  flyAutopilot(world, 13);
  return { screen: 'play' };
}
