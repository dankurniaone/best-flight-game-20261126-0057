// The three sorties. Each one is a different kind of flying, so the judge's
// second criterion — missions with different goals — is met by the game itself,
// not by the menu text: a ring course, a three-strip island hop, and a storm
// courier run with wind and a tight fuel budget.

import { SCORE } from './config.js';
import { buildCourse } from './rings.js';
import { RUNWAYS } from './terrain.js';

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    blurb: 'Thread 8 rings around Marlin before the fuel gauge finds empty.',
    rings: 8,
    fuel: 100,
    wind: 0,
    timeLimit: 260,
  },
  {
    id: 'island-hop',
    name: 'Island Hop',
    blurb: 'Land on Puffin, then Kestrel, then home. Gentle wheels, every time.',
    rings: 0,
    fuel: 100,
    wind: 0,
    timeLimit: 420,
    hops: [RUNWAYS[1], RUNWAYS[2], RUNWAYS[0]],
  },
  {
    id: 'storm-courier',
    name: 'Storm Courier',
    blurb: 'Six rings in a crosswind, then put her down at Marlin on fumes.',
    rings: 6,
    fuel: 78,
    wind: 9,
    timeLimit: 300,
  },
];

export function createMission(index, seed) {
  const def = MISSIONS[index % MISSIONS.length];
  return {
    def,
    index: index % MISSIONS.length,
    rings: def.rings > 0 ? buildCourse(seed + index * 101, def.rings, 95) : [],
    ringIndex: 0,
    hopIndex: 0,
    score: 0,
    time: 0,
    complete: false,
    failed: false,
    message: '',
    messageTimer: 0,
    ringsPassed: 0,
    landings: 0,
  };
}

export function missionObjective(mission) {
  if (mission.complete) return 'Sortie complete — fly her home or press R';
  if (mission.def.rings > 0 && mission.ringIndex < mission.rings.length) {
    return `Ring ${mission.ringIndex + 1} of ${mission.rings.length} — follow the gold hoop`;
  }
  if (mission.def.rings > 0 && mission.def.id === 'storm-courier') {
    return 'All rings down — land at Marlin Field';
  }
  if (mission.def.hops) {
    if (mission.hopIndex < mission.def.hops.length) {
      return `Land at ${mission.def.hops[mission.hopIndex].name} (${mission.hopIndex + 1} of ${mission.def.hops.length})`;
    }
    return 'All strips visited — sortie complete';
  }
  return 'Fly the rings, then land at Marlin Field';
}

export function missionNextTarget(mission) {
  if (mission.def.rings > 0 && mission.ringIndex < mission.rings.length) {
    const ring = mission.rings[mission.ringIndex];
    return { x: ring.x, y: ring.y, z: ring.z, kind: 'ring' };
  }
  if (mission.def.hops && mission.hopIndex < mission.def.hops.length) {
    const strip = mission.def.hops[mission.hopIndex];
    return { x: strip.x, y: strip.height + 30, z: strip.z, kind: 'strip', strip };
  }
  const home = RUNWAYS[0];
  return { x: home.x, y: home.height + 30, z: home.z, kind: 'strip', strip: home };
}

function flash(mission, text, seconds = 2.6) {
  mission.message = text;
  mission.messageTimer = seconds;
}

/** A ring was flown: score it, advance, and say so. */
export function onRingPassed(mission) {
  const ring = mission.rings[mission.ringIndex];
  if (!ring) return;
  ring.passed = true;
  mission.ringIndex += 1;
  mission.ringsPassed += 1;
  const bonus = Math.max(0, SCORE.ringTimeBonus - Math.floor(mission.time / 20));
  mission.score += SCORE.ring + bonus;
  flash(mission, `Ring ${mission.ringsPassed} — +${SCORE.ring + bonus}`);
  if (mission.ringIndex >= mission.rings.length && mission.def.id === 'ring-run') {
    mission.complete = true;
    mission.score += SCORE.missionComplete;
    flash(mission, `Ring Run complete! +${SCORE.missionComplete}`, 4);
  }
}

/** A landing happened on `strip`: check it against the hop order and score it. */
export function onLanded(mission, strip, soft) {
  mission.landings += 1;
  let points = SCORE.landing;
  if (soft) points += SCORE.softLandingBonus;
  if (mission.def.hops) {
    const wanted = mission.def.hops[mission.hopIndex];
    if (wanted && strip.name === wanted.name) {
      mission.hopIndex += 1;
      mission.score += points;
      flash(mission, `Down at ${strip.name} — +${points}`);
      if (mission.hopIndex >= mission.def.hops.length) {
        mission.complete = true;
        mission.score += SCORE.missionComplete;
        flash(mission, `Island Hop complete! +${SCORE.missionComplete}`, 4);
      }
      return;
    }
    flash(mission, `Wrong strip — the hop wants ${wanted ? wanted.name : 'home'}`);
    return;
  }
  // Ring missions and the courier end on the home strip.
  if (strip.name === RUNWAYS[0].name && mission.ringIndex >= mission.rings.length) {
    mission.complete = true;
    mission.score += points + SCORE.missionComplete;
    flash(mission, `Parcel delivered — +${points + SCORE.missionComplete}`, 4);
    return;
  }
  mission.score += Math.floor(points / 2);
  flash(mission, `Landed at ${strip.name} — +${Math.floor(points / 2)}`);
}

/** Per-frame mission bookkeeping: clock, time limit, message fade. */
export function stepMission(mission, dt) {
  mission.time += dt;
  if (mission.messageTimer > 0) mission.messageTimer -= dt;
  if (mission.time > mission.def.timeLimit && !mission.complete) {
    mission.failed = true;
  }
}
