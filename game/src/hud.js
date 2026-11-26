// The cockpit overlay: a 2D canvas drawn over the 3D view. Instruments lit,
// not drawn flat: glowing dials, a compass tape, an artificial horizon, fuel
// and damage gauges, the mission banner and the toast messages. Screens
// (title, pause, over, complete) are drawn here too, so the screenshots carry
// them.

import { PALETTE, FONT, FONT_MONO } from './config.js';
import { missionObjective } from './missions.js';

const W = 1280;
const H = 720;

function panel(ctx, x, y, w, h, radius = 10) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour, align = 'left', font = FONT) {
  ctx.fillStyle = colour;
  ctx.font = `${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function headingLabel(degrees) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(((degrees % 360) + 360) % 360 / 45) % 8;
  return points[index];
}

function formatHeading(radians) {
  const degrees = ((radians * 180) / Math.PI) % 360;
  return (((degrees % 360) + 360) % 360).toFixed(0).padStart(3, '0');
}

function formatAltitude(metres) {
  return `${Math.round(metres * 3.28084).toLocaleString('en-US')} ft`;
}

function formatSpeed(ms) {
  return `${Math.round(ms * 1.94384)} kt`;
}

function drawCompass(ctx, heading) {
  const cx = W / 2;
  const y = 34;
  const degrees = ((heading * 180) / Math.PI) % 360;
  const norm = ((degrees % 360) + 360) % 360;
  panel(ctx, cx - 210, 12, 420, 64, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 200, 14, 400, 60);
  ctx.clip();
  // Anchor the tape to absolute degrees: every 15 degrees, so the 45-degree
  // majors (and their labels) are always in the same place. An offset loop
  // keyed to the heading drifts and the labels vanish for most headings.
  const startDeg = Math.floor(norm / 15) * 15 - 180;
  for (let deg = startDeg; deg <= startDeg + 360; deg += 15) {
    const wrapped = ((deg % 360) + 360) % 360;
    const x = cx + (deg - norm) * 2.2;
    const major = wrapped % 45 === 0;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x, y + (major ? 22 : 14));
    ctx.stroke();
    if (major) {
      const label = wrapped % 90 === 0 ? headingLabel(wrapped) : String(wrapped);
      text(ctx, label, x, y + 38, 12, PALETTE.hudText, 'center', FONT_MONO);
    }
  }
  ctx.restore();
  // Centre caret and the digital readout.
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 12);
  ctx.lineTo(cx + 7, 12);
  ctx.lineTo(cx, 22);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${formatHeading(heading)}° ${headingLabel(norm)}`, cx, 92, 13, PALETTE.hudAmber, 'center', FONT_MONO);
}

function drawAttitude(ctx, plane) {
  const cx = 118;
  const cy = H - 118;
  const r = 78;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  // Sky and ground roll with the plane; the pitch ladder slides with pitch.
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPixels = plane.pitch * 220;
  ctx.fillStyle = '#3f7fc4';
  ctx.fillRect(-r - 4, -r - 4 - pitchPixels, r * 2 + 8, r + 4 + pitchPixels);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r - 4, -pitchPixels, r * 2 + 8, r + 4 + pitchPixels);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, -pitchPixels);
  ctx.lineTo(r, -pitchPixels);
  ctx.stroke();
  for (const deg of [-20, -10, 10, 20]) {
    const y = -pitchPixels - (deg * Math.PI / 180) * 220;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-26, y);
    ctx.lineTo(26, y);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed wings and the bezel.
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 44, cy);
  ctx.lineTo(cx - 14, cy);
  ctx.moveTo(cx + 14, cy);
  ctx.lineTo(cx + 44, cy);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'ATT', cx, cy + r + 20, 11, 'rgba(238,244,248,0.75)', 'center', FONT_MONO);
}

function drawGauge(ctx, x, y, w, label, fraction, colour, warnAt = 0.25) {
  text(ctx, label, x, y - 6, 11, 'rgba(238,244,248,0.8)', 'left', FONT_MONO);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 12, 6);
  ctx.fill();
  const low = fraction <= warnAt;
  ctx.fillStyle = low ? PALETTE.hudRed : colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(8, w * Math.max(0, Math.min(1, fraction))), 12, 6);
  ctx.fill();
}

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');

  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.width = Math.round(W * scale * window.devicePixelRatio);
    canvas.height = Math.round(H * scale * window.devicePixelRatio);
    canvas.style.width = `${Math.round(W * scale)}px`;
    canvas.style.height = `${Math.round(H * scale)}px`;
  }

  function draw(state, screen, best) {
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const plane = state.plane;
    const mission = state.mission;
    if (!plane) return;

    // The title screen is its own full overlay: no flight instruments behind it.
    if (screen === 'title') {
      drawTitle(ctx, best);
      return;
    }

    // Crosshair.
    ctx.strokeStyle = 'rgba(238,244,248,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 22, H / 2);
    ctx.lineTo(W / 2 - 8, H / 2);
    ctx.moveTo(W / 2 + 8, H / 2);
    ctx.lineTo(W / 2 + 22, H / 2);
    ctx.moveTo(W / 2, H / 2 - 22);
    ctx.lineTo(W / 2, H / 2 - 8);
    ctx.moveTo(W / 2, H / 2 + 8);
    ctx.lineTo(W / 2, H / 2 + 22);
    ctx.stroke();

    drawCompass(ctx, plane.heading);

    // Airspeed, top left.
    panel(ctx, 24, 24, 190, 84);
    text(ctx, 'AIRSPEED', 40, 48, 11, 'rgba(238,244,248,0.7)', 'left', FONT_MONO);
    text(ctx, formatSpeed(plane.speed), 40, 84, 30, PALETTE.hudText, 'left', FONT_MONO);
    const stall = plane.speed < 30;
    text(ctx, stall ? 'STALL' : 'THR ' + Math.round(plane.throttle * 100) + '%', 40, 100, 12, stall ? PALETTE.hudRed : PALETTE.hudGreen, 'left', FONT_MONO);

    // Altitude, top right.
    panel(ctx, W - 214, 24, 190, 84);
    text(ctx, 'ALTITUDE', W - 198, 48, 11, 'rgba(238,244,248,0.7)', 'left', FONT_MONO);
    text(ctx, formatAltitude(Math.max(0, plane.y)), W - 198, 84, 30, PALETTE.hudText, 'left', FONT_MONO);
    const vs = plane.verticalSpeed;
    text(ctx, `V/S ${(vs >= 0 ? '+' : '')}${(vs * 196.85).toFixed(0)} fpm`, W - 198, 100, 12, vs < -4 ? PALETTE.hudRed : PALETTE.hudGreen, 'left', FONT_MONO);

    // Attitude indicator, bottom left.
    drawAttitude(ctx, plane);

    // Fuel, damage, throttle, bottom right.
    panel(ctx, W - 274, H - 132, 250, 108);
    drawGauge(ctx, W - 258, H - 108, 218, 'FUEL', plane.fuel / 100, PALETTE.hudAmber, 0.25);
    drawGauge(ctx, W - 258, H - 74, 218, 'DAMAGE', plane.damage / 100, PALETTE.hudRed, 0.99);
    drawGauge(ctx, W - 258, H - 40, 218, 'THROTTLE', plane.throttle, '#7ec8ff', 0);

    // Mission banner and score.
    if (mission) {
      panel(ctx, W / 2 - 260, 116, 520, 40);
      text(ctx, mission.def.name.toUpperCase(), W / 2 - 244, 141, 12, PALETTE.hudAmber, 'left', FONT_MONO);
      text(ctx, missionObjective(mission), W / 2 + 244, 141, 13, PALETTE.hudText, 'right');
      text(ctx, `SCORE ${mission.score}`, W / 2, 178, 15, PALETTE.hudText, 'center', FONT_MONO);
      const target = state.nextTarget;
      if (target && screen === 'play') {
        const dx = target.x - plane.x;
        const dz = target.z - plane.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        text(ctx, `${target.kind === 'ring' ? 'NEXT RING' : 'NEXT STRIP'} ${Math.round(dist)} m`, W / 2, 198, 12, PALETTE.hudAmber, 'center', FONT_MONO);
      }
      const timeLeft = Math.max(0, mission.def.timeLimit - mission.time);
      const mins = Math.floor(timeLeft / 60);
      const secs = Math.floor(timeLeft % 60).toString().padStart(2, '0');
      text(ctx, `${mins}:${secs}`, W - 40, 141, 14, timeLeft < 45 ? PALETTE.hudRed : PALETTE.hudText, 'right', FONT_MONO);
    }

    // Toast message.
    if (mission && mission.messageTimer > 0) {
      const alpha = Math.min(1, mission.messageTimer);
      ctx.globalAlpha = alpha;
      panel(ctx, W / 2 - 190, H - 210, 380, 40);
      text(ctx, mission.message, W / 2, H - 184, 16, PALETTE.hudAmber, 'center');
      ctx.globalAlpha = 1;
    }

    // Screens.
    if (screen === 'title') drawTitle(ctx, best);
    else if (screen === 'paused') drawCentred(ctx, 'PAUSED', 'Press P or Space to keep flying');
    else if (screen === 'over') drawCentred(ctx, 'FLIGHT OVER', state.overReason || '', `Score ${mission ? mission.score : 0}   Best ${best}`);
    else if (screen === 'complete') drawCentred(ctx, 'SORTIE COMPLETE', 'The parcel is home. The Kestrel-9 lives to fly another day.', `Score ${mission ? mission.score : 0}   Best ${best}`);
  }

  function drawCentred(ctx, title, line1, line2) {
    ctx.fillStyle = 'rgba(4, 10, 18, 0.55)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, title, W / 2, H / 2 - 30, 44, PALETTE.hudText, 'center');
    if (line1) text(ctx, line1, W / 2, H / 2 + 12, 17, 'rgba(238,244,248,0.85)', 'center');
    if (line2) text(ctx, line2, W / 2, H / 2 + 42, 15, PALETTE.hudAmber, 'center', FONT_MONO);
    text(ctx, 'Press R to fly again', W / 2, H / 2 + 84, 14, 'rgba(238,244,248,0.6)', 'center');
  }

  function drawTitle(ctx, best) {
    ctx.fillStyle = 'rgba(4, 10, 18, 0.42)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'SKYLINE COURIER', W / 2, 168, 58, PALETTE.hudText, 'center');
    text(ctx, 'A Kestrel-9 courier over the Marlin Archipelago', W / 2, 202, 18, PALETTE.hudAmber, 'center');
    panel(ctx, W / 2 - 300, 250, 600, 196);
    text(ctx, '1  RING RUN — thread 8 rings around Marlin', W / 2 - 276, 288, 16, PALETTE.hudText, 'left');
    text(ctx, '2  ISLAND HOP — land on Puffin, Kestrel, home', W / 2 - 276, 322, 16, PALETTE.hudText, 'left');
    text(ctx, '3  STORM COURIER — rings in a crosswind, then land', W / 2 - 276, 356, 16, PALETTE.hudText, 'left');
    text(ctx, 'W/S throttle · Arrows pitch and roll · Q/E rudder · Mouse steers too', W / 2 - 276, 402, 14, 'rgba(238,244,248,0.75)', 'left');
    text(ctx, 'Land gently on a strip: slow, level, under 34 kt. Mind the fuel.', W / 2 - 276, 428, 14, 'rgba(238,244,248,0.75)', 'left');
    text(ctx, 'Press 1, 2 or 3 to pick a sortie — or Space to fly Ring Run', W / 2, 486, 16, PALETTE.hudText, 'center');
    if (best > 0) text(ctx, `BEST SCORE ${best}`, W / 2, 524, 14, PALETTE.hudAmber, 'center', FONT_MONO);
  }

  return { resize, draw };
}
