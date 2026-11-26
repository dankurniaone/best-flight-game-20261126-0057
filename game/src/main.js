// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, flight over and sortie complete.
//
// ?seed=N fixes the ring course. ?shot=cover|play|land|title (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createPlane, stepPlane } from './aircraft.js';
import { createMission, onRingPassed, onLanded, stepMission, missionNextTarget } from './missions.js';
import { ringPassed } from './rings.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_MISSION_1, ACTION_MISSION_2, ACTION_MISSION_3 } from './input.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { heightAt, runwayAt, RUNWAYS as STRIPS } from './terrain.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const status = document.getElementById('status');

const renderer = createRenderer(glCanvas);
const hud = createHud(hudCanvas);
const audio = createAudio();

// Size the HUD canvas before anything draws on it: a canvas left at its
// 300x150 default stretches the whole overlay out of shape.
hud.resize();
window.addEventListener('resize', () => hud.resize());

const home = STRIPS[0];

function parkPlane() {
  const back = 280;
  const plane = createPlane(
    home.x - Math.sin(home.heading) * back,
    home.height + 1.6,
    home.z - Math.cos(home.heading) * back,
    home.heading,
  );
  plane.fuel = 100;
  return plane;
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

const world = {
  plane: parkPlane(),
  mission: createMission(0, seed),
  nextTarget: null,
  overReason: '',
};

function resetSortie(missionIndex) {
  world.plane = parkPlane();
  world.mission = createMission(missionIndex, seed);
  world.plane.fuel = world.mission.def.fuel;
  world.overReason = '';
}

function runShot(name) {
  resetSortie(0);
  const scene = stageShot(name, world);
  world.nextTarget = missionNextTarget(world.mission);
  let painted = 0;
  function paint() {
    renderer.chase(world.plane, 1);
    renderer.draw(world, 13);
    hud.draw(world, scene.screen, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(glCanvas);
  let screen = 'title';
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  let throttleTarget = 0;
  let missionIndex = 0;
  let stallAnnounced = false;

  function announce(message) {
    status.textContent = message;
  }

  function startSortie(index) {
    missionIndex = index;
    resetSortie(index);
    throttleTarget = 0;
    screen = 'play';
    audio.unlock();
    announce(`Flying ${world.mission.def.name}. ${world.mission.def.blurb}`);
  }

  function endFlight(reason) {
    screen = 'over';
    world.overReason = reason;
    audio.crash();
    if (world.mission.score > best) {
      best = world.mission.score;
      saveBest(best);
    }
    announce(`Flight over: ${reason}. Score ${world.mission.score}. Best ${best}.`);
  }

  function completeSortie() {
    screen = 'complete';
    audio.win();
    if (world.mission.score > best) {
      best = world.mission.score;
      saveBest(best);
    }
    announce(`Sortie complete. Score ${world.mission.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MISSION_1 && screen === 'title') startSortie(0);
    else if (actions & ACTION_MISSION_2 && screen === 'title') startSortie(1);
    else if (actions & ACTION_MISSION_3 && screen === 'title') startSortie(2);
    else if (actions & ACTION_CONFIRM && screen === 'title') startSortie(0);
    else if (actions & ACTION_CONFIRM && screen === 'over') startSortie(missionIndex);
    else if (actions & ACTION_CONFIRM && screen === 'complete') startSortie(missionIndex);
    else if (actions & ACTION_CONFIRM && screen === 'play' && world.plane.landed) {
      // Wheels up again: a hop landing is a stop, not the end of the sortie.
      world.plane.landed = false;
      world.plane.y = heightAt(world.plane.x, world.plane.z) + 4;
      world.plane.speed = 12;
      throttleTarget = 0.5;
      announce('Rolling again.');
    } else if (actions & ACTION_PAUSE && screen === 'play') {
      screen = 'paused';
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === 'paused') {
      screen = 'play';
      announce('Flying.');
    }
    if (actions & ACTION_RESTART && (screen === 'play' || screen === 'paused' || screen === 'over' || screen === 'complete')) {
      startSortie(missionIndex);
    }
  }

  function step() {
    const plane = world.plane;
    const mission = world.mission;
    if (screen === 'title') {
      // The parked Kestrel idles on the strip while the camera orbits.
      plane.propeller += STEP * 3;
      return;
    }
    if (plane.landed) return;
    const controls = input.controls();
    throttleTarget = Math.max(0, Math.min(1, throttleTarget + controls.throttleDelta * STEP * 0.9));
    const windX = mission.def.wind > 0 ? Math.sin(mission.time * 0.7) * mission.def.wind * 0.4 : 0;
    const windZ = mission.def.wind > 0 ? Math.cos(mission.time * 0.5) * mission.def.wind * 0.3 : 0;
    const prevX = plane.x;
    const prevY = plane.y;
    const prevZ = plane.z;
    const event = stepPlane(plane, {
      pitch: controls.pitch,
      roll: controls.roll,
      rudder: controls.rudder,
      throttle: throttleTarget,
      windX,
      windZ,
    }, STEP);
    stepMission(mission, STEP);
    if (mission.failed) {
      endFlight('Out of time — the sortie window closed');
      return;
    }
    if (mission.ringIndex < mission.rings.length) {
      const ring = mission.rings[mission.ringIndex];
      if (ringPassed(ring, plane, prevX, prevY, prevZ)) {
        onRingPassed(mission);
        audio.ring();
        if (mission.complete) {
          completeSortie();
          return;
        }
      }
    }
    if (event === 'stall' && !stallAnnounced) {
      stallAnnounced = true;
      announce('Stall! Nose down, throttle up.');
    } else if (event !== 'stall') {
      stallAnnounced = false;
    }
    if (event === 'scrape') {
      announce(`Scraped the hillside — damage ${Math.round(plane.damage)}%.`);
    }
    if (event === 'landed') {
      // Which strip did the wheels actually touch?
      const touched = runwayAt(plane.x, plane.z) || STRIPS[0];
      const soft = Math.abs(plane.verticalSpeed) < 3 && plane.speed < 28;
      onLanded(mission, touched, soft);
      audio.land();
      if (mission.complete) {
        completeSortie();
        return;
      }
      announce(`Down at ${touched.name}. Press Space to roll again.`);
    }
    if (event === 'crash-terrain' || event === 'crash-water') {
      endFlight(plane.crashReason === 'ditched in the sea'
        ? 'Ditched in the sea'
        : 'Crashed into the hillside');
    }
    world.nextTarget = missionNextTarget(mission);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    time += Math.min((now - last) / 1000, MAX_FRAME);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === 'title') {
      accumulator = 0;
      step();
      renderer.orbit(time);
    } else if (screen === 'play') {
      accumulator += dt;
      while (accumulator >= STEP) {
        step();
        accumulator -= STEP;
        if (screen !== 'play') break;
      }
      renderer.chase(world.plane, dt);
    } else {
      accumulator = 0;
      renderer.chase(world.plane, dt);
    }
    audio.update(throttleTarget, world.plane.speed, screen === 'play');
    renderer.draw(world, time);
    hud.draw(world, screen, best);
  }

  announce('Skyline Courier. Press 1, 2 or 3 to pick a sortie, or Space to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
