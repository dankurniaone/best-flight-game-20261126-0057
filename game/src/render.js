// The scene renderer: a gradient sky dome with a sun, a lit coloured world
// (terrain, sea, runways, rings, the plane), and soft billboard clouds. One
// WebGL context, three small shader programs, all geometry built by the other
// modules. The camera is a chase camera with a hint of the plane's bank.

import { WORLD, PALETTE, CAMERA } from './config.js';
import { createRandom, range } from './random.js';
import {
  createContext, compileProgram, createMesh, bindMesh,
  matIdentity, matMultiply, matPerspective, matLookAt, matTranslate,
  matRotateX, matRotateY, matRotateZ, matScale, matNormal,
} from './gl.js';
import { buildTerrainMesh, buildRunwayMeshes, heightAt } from './terrain.js';
import { buildPlaneMesh, buildPropellerMesh } from './aircraft.js';
import { buildRingMesh } from './rings.js';

const SKY_VERT = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const SKY_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uSunDir;
uniform float uTanHalfFov;
uniform float uAspect;
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uForward + uRight * ndc.x * uTanHalfFov * uAspect + uUp * ndc.y * uTanHalfFov);
  float h = clamp(dir.y, -0.12, 1.0);
  vec3 horizon = vec3(0.78, 0.88, 0.96);
  vec3 top = vec3(0.22, 0.45, 0.78);
  vec3 col = mix(horizon, top, pow(max(h, 0.0), 0.55));
  float sunAmount = max(dot(dir, uSunDir), 0.0);
  col += vec3(1.0, 0.92, 0.72) * pow(sunAmount, 220.0) * 1.4;
  col += vec3(1.0, 0.85, 0.55) * pow(sunAmount, 8.0) * 0.18;
  if (dir.y < 0.0) col = mix(col, vec3(0.36, 0.52, 0.66), clamp(-dir.y * 6.0, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

const COLOUR_VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColour;
uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat3 uNormal;
varying vec3 vColour;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vNormal = uNormal * aNormal;
  vColour = aColour;
  vec4 view = uMVP * world;
  vDepth = -view.z;
  gl_Position = view;
}
`;

const COLOUR_FRAG = `
precision mediump float;
varying vec3 vColour;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vDepth;
uniform vec3 uLightDir;
uniform vec3 uFogColour;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlpha;
uniform float uEmissive;
uniform float uTime;
uniform float uShimmer;
uniform vec3 uTint;
void main() {
  vec3 n = normalize(vNormal);
  float lambert = 0.52 + 0.48 * max(dot(n, uLightDir), 0.0);
  vec3 col = vColour * uTint * (lambert + uEmissive);
  if (uShimmer > 0.0) {
    col += sin(vWorld.x * 0.045 + vWorld.z * 0.03 + uTime * 0.7) * 0.012 * uShimmer;
  }
  float fog = clamp((vDepth - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  col = mix(col, uFogColour, fog * 0.85);
  gl_FragColor = vec4(col, uAlpha);
}
`;

const CLOUD_VERT = `
attribute vec3 aPosition;
attribute vec2 aUv;
uniform mat4 uMVP;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uMVP * vec4(aPosition, 1.0);
}
`;

const CLOUD_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uAlpha;
void main() {
  vec4 tex = texture2D(uTexture, vUv);
  gl_FragColor = vec4(vec3(1.0), tex.a * uAlpha);
}
`;

function makeCloudTexture(gl) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const puffs = [
    [64, 74, 44], [40, 80, 30], [88, 80, 30], [52, 58, 32], [78, 60, 28],
  ];
  for (const [x, y, r] of puffs) {
    const gradient = ctx.createRadialGradient(x, y, 2, x, y, r);
    gradient.addColorStop(0, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(0.7, 'rgba(255,255,255,0.35)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export function createRenderer(canvas) {
  const gl = createContext(canvas);
  const skyProgram = compileProgram(gl, SKY_VERT, SKY_FRAG);
  const colourProgram = compileProgram(gl, COLOUR_VERT, COLOUR_FRAG);
  const cloudProgram = compileProgram(gl, CLOUD_VERT, CLOUD_FRAG);

  // Full-screen triangle for the sky.
  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const terrainMesh = createMesh(gl, buildTerrainMesh());
  const runwayMeshes = buildRunwayMeshes().map(({ slab, markings }) => ({
    slab: createMesh(gl, slab),
    markings: createMesh(gl, markings),
  }));
  const planeMesh = createMesh(gl, buildPlaneMesh());
  const propellerMesh = createMesh(gl, buildPropellerMesh());
  const ringMesh = createMesh(gl, buildRingMesh());
  const cloudTexture = makeCloudTexture(gl);

  // Sea: one big quad at y = 0.3, drawn under the terrain's shoreline.
  const seaSize = WORLD.halfSize + 600;
  const seaMesh = createMesh(gl, {
    positions: [
      -seaSize, 0.3, -seaSize, seaSize, 0.3, -seaSize, seaSize, 0.3, seaSize,
      -seaSize, 0.3, -seaSize, seaSize, 0.3, seaSize, -seaSize, 0.3, seaSize,
    ],
    normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    colours: [
      ...PALETTE.sea, ...PALETTE.sea, ...PALETTE.sea,
      ...PALETTE.sea, ...PALETTE.sea, ...PALETTE.sea,
    ],
    indices: [0, 1, 2, 3, 4, 5],
  });

  // Clouds: 26 seeded puffs drifting slowly over the archipelago.
  const cloudRandom = createRandom(777);
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: range(cloudRandom, -1900, 1900),
      y: range(cloudRandom, 210, 330),
      z: range(cloudRandom, -1900, 1900),
      scale: range(cloudRandom, 130, 260),
      drift: range(cloudRandom, 0.4, 1.4),
    });
  }
  const cloudBuffer = gl.createBuffer();
  const cloudIndexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cloudIndexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);

  const lightDir = (() => {
    const d = [0.45, 0.72, 0.35];
    const len = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    return [d[0] / len, d[1] / len, d[2] / len];
  })();

  const cameraState = { eye: [0, 60, -40], target: [0, 20, 0], up: [0, 1, 0] };

  function drawColour(program, mesh, mvp, model, alpha, emissive, shimmer, tint) {
    gl.useProgram(program);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'uMVP'), false, new Float32Array(mvp));
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'uModel'), false, new Float32Array(model));
    gl.uniformMatrix3fv(gl.getUniformLocation(program, 'uNormal'), false, new Float32Array(matNormal(model)));
    gl.uniform3fv(gl.getUniformLocation(program, 'uLightDir'), new Float32Array(lightDir));
    gl.uniform3fv(gl.getUniformLocation(program, 'uFogColour'), new Float32Array(PALETTE.skyHorizon));
    gl.uniform1f(gl.getUniformLocation(program, 'uFogNear'), WORLD.fogNear);
    gl.uniform1f(gl.getUniformLocation(program, 'uFogFar'), WORLD.fogFar);
    gl.uniform1f(gl.getUniformLocation(program, 'uAlpha'), alpha);
    gl.uniform1f(gl.getUniformLocation(program, 'uEmissive'), emissive);
    gl.uniform1f(gl.getUniformLocation(program, 'uShimmer'), shimmer);
    gl.uniform3fv(gl.getUniformLocation(program, 'uTint'), new Float32Array(tint || [1, 1, 1]));
    bindMesh(gl, program, mesh);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function drawScene(state, time) {
    const { width, height } = canvas;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.78, 0.88, 0.96, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = width / height;
    const fov = 1.15;
    const projection = matPerspective(fov, aspect, 0.5, 9000);
    const view = matLookAt(cameraState.eye, cameraState.target, cameraState.up);
    const viewProjection = matMultiply(projection, view);

    // Sky first, depth writes off.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProgram);
    const forward = [
      cameraState.target[0] - cameraState.eye[0],
      cameraState.target[1] - cameraState.eye[1],
      cameraState.target[2] - cameraState.eye[2],
    ];
    const fl = Math.sqrt(forward[0] ** 2 + forward[1] ** 2 + forward[2] ** 2) || 1;
    const fwd = [forward[0] / fl, forward[1] / fl, forward[2] / fl];
    const right = [fwd[2], 0, -fwd[0]];
    const rl = Math.sqrt(right[0] ** 2 + right[2] ** 2) || 1;
    const rgt = [right[0] / rl, 0, right[2] / rl];
    const up = [
      rgt[1] * fwd[2] - rgt[2] * fwd[1],
      rgt[2] * fwd[0] - rgt[0] * fwd[2],
      rgt[0] * fwd[1] - rgt[1] * fwd[0],
    ];
    gl.uniform3fv(gl.getUniformLocation(skyProgram, 'uForward'), new Float32Array(fwd));
    gl.uniform3fv(gl.getUniformLocation(skyProgram, 'uRight'), new Float32Array(rgt));
    gl.uniform3fv(gl.getUniformLocation(skyProgram, 'uUp'), new Float32Array(up));
    gl.uniform3fv(gl.getUniformLocation(skyProgram, 'uSunDir'), new Float32Array(lightDir));
    gl.uniform1f(gl.getUniformLocation(skyProgram, 'uTanHalfFov'), Math.tan(fov / 2));
    gl.uniform1f(gl.getUniformLocation(skyProgram, 'uAspect'), aspect);
    const skyLoc = gl.getAttribLocation(skyProgram, 'aPosition');
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(skyLoc);
    gl.vertexAttribPointer(skyLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    const identity = matIdentity();
    gl.uniform1f(gl.getUniformLocation(colourProgram, 'uTime'), time);

    // Sea, then terrain, then runway slabs and markings.
    drawColour(colourProgram, seaMesh, viewProjection, identity, 0.94, 0, 1);
    drawColour(colourProgram, terrainMesh, viewProjection, identity, 1, 0, 0);
    for (const runway of runwayMeshes) {
      drawColour(colourProgram, runway.slab, viewProjection, identity, 1, 0, 0);
      drawColour(colourProgram, runway.markings, viewProjection, identity, 1, 0.05, 0);
    }

    // Rings: the next one glows gold and breathes; passed ones go green.
    if (state.mission) {
      const pulse = 1 + Math.sin(time * 3) * 0.035;
      state.mission.rings.forEach((ring, index) => {
        let scale = 1;
        let emissive = 0.12;
        let tint = PALETTE.ringLater;
        if (ring.passed) {
          tint = PALETTE.ringDone;
          emissive = 0.3;
        } else if (index === state.mission.ringIndex) {
          tint = PALETTE.ringNext;
          emissive = 0.55;
          scale = pulse;
        }
        const model = matMultiply(
          matTranslate(ring.x, ring.y, ring.z),
          matMultiply(matRotateY(ring.heading), matScale(scale, scale, scale)),
        );
        drawColour(colourProgram, ringMesh, viewProjection, model, 1, emissive, 0, tint);
      });
    }

    // The plane and its spinning propeller.
    if (state.plane) {
      const p = state.plane;
      const model = matMultiply(
        matTranslate(p.x, p.y, p.z),
        matMultiply(
          matRotateY(p.heading),
          matMultiply(matRotateX(-p.pitch), matRotateZ(-p.roll)),
        ),
      );
      // A touch of emissive lift so the cream fuselage reads against the sea
      // even when the sun is behind the camera.
      drawColour(colourProgram, planeMesh, viewProjection, model, 1, 0.28, 0);
      const propModel = matMultiply(
        model,
        matMultiply(matTranslate(0, 0, 2.75), matRotateZ(p.propeller)),
      );
      drawColour(colourProgram, propellerMesh, viewProjection, propModel, 1, 0, 0);
    }

    // Clouds last: soft billboards, always facing the camera.
    gl.useProgram(cloudProgram);
    gl.uniform1f(gl.getUniformLocation(cloudProgram, 'uAlpha'), 0.85);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cloudTexture);
    gl.uniform1i(gl.getUniformLocation(cloudProgram, 'uTexture'), 0);
    const cloudPosLoc = gl.getAttribLocation(cloudProgram, 'aPosition');
    const cloudUvLoc = gl.getAttribLocation(cloudProgram, 'aUv');
    gl.bindBuffer(gl.ARRAY_BUFFER, cloudBuffer);
    gl.enableVertexAttribArray(cloudPosLoc);
    gl.vertexAttribPointer(cloudPosLoc, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(cloudUvLoc);
    gl.vertexAttribPointer(cloudUvLoc, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cloudIndexBuffer);
    for (const cloud of clouds) {
      const cx = cloud.x + time * cloud.drift;
      const wrapped = ((cx + 2100) % 4200) - 2100;
      const s = cloud.scale;
      const verts = new Float32Array([
        wrapped - s * rgt[0], cloud.y - s * 0.45, cloud.z - s * rgt[2], 0, 0,
        wrapped + s * rgt[0], cloud.y - s * 0.45, cloud.z + s * rgt[2], 1, 0,
        wrapped + s * rgt[0], cloud.y + s * 0.45, cloud.z + s * rgt[2], 1, 1,
        wrapped - s * rgt[0], cloud.y + s * 0.45, cloud.z - s * rgt[2], 0, 1,
      ]);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      // The billboard's own model is identity: corners are already in world space.
      gl.uniformMatrix4fv(
        gl.getUniformLocation(cloudProgram, 'uMVP'), false, new Float32Array(viewProjection),
      );
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
  }

  return {
    /** Move the chase camera toward the plane, smoothly. */
    chase(plane, dt) {
      const fx = Math.sin(plane.heading);
      const fz = Math.cos(plane.heading);
      const eyeX = plane.x - fx * CAMERA.distance;
      const eyeZ = plane.z - fz * CAMERA.distance;
      const eyeY = plane.y + CAMERA.height + Math.sin(plane.pitch) * 2;
      const k = 1 - Math.exp(-dt * 7);
      cameraState.eye[0] += (eyeX - cameraState.eye[0]) * k;
      cameraState.eye[1] += (eyeY - cameraState.eye[1]) * k;
      cameraState.eye[2] += (eyeZ - cameraState.eye[2]) * k;
      const targetX = plane.x + fx * CAMERA.lookAhead;
      const targetZ = plane.z + fz * CAMERA.lookAhead;
      cameraState.target[0] += (targetX - cameraState.target[0]) * k;
      cameraState.target[1] += (plane.y + 1 - cameraState.target[1]) * k;
      cameraState.target[2] += (targetZ - cameraState.target[2]) * k;
      // The camera banks a little with the plane, so turns feel like turns.
      const roll = plane.roll * 0.22;
      cameraState.up = [Math.sin(roll), Math.cos(roll), 0];
    },
    /** A slow scenic orbit for the title screen. */
    orbit(time) {
      const a = time * 0.045;
      cameraState.eye = [Math.sin(a) * 900, 260 + Math.sin(time * 0.11) * 40, Math.cos(a) * 900];
      cameraState.target = [0, 40, 0];
      cameraState.up = [0, 1, 0];
    },
    /** Place the camera exactly (screenshot staging). */
    place(eye, target) {
      cameraState.eye = [...eye];
      cameraState.target = [...target];
      cameraState.up = [0, 1, 0];
    },
    draw(state, time) {
      drawScene(state, time);
    },
  };
}
