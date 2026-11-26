// Target rings: glowing hoops the pilot flies through. One ring is "next" at a
// time; passing through its centre within the hoop's radius scores. Rings are
// placed by a seeded course so every seed flies the same route.

import { createRandom, range } from './random.js';
import { heightAt } from './terrain.js';

export const RING_RADIUS = 14;
export const RING_TUBE = 1.1;

/**
 * A ring course around the archipelago: `count` hoops at cruising altitude,
 * each one facing the next so the line through them reads as a route.
 */
export function buildCourse(seed, count, altitude) {
  const random = createRandom(seed);
  const rings = [];
  // Waypoints loop around the main island, dipping toward the outer islands.
  const stops = [
    [420, 320], [820, -260], [240, -860], [-560, -720],
    [-980, -60], [-720, 620], [-140, 880], [180, 640],
  ];
  for (let i = 0; i < count; i += 1) {
    const [wx, wz] = stops[i % stops.length];
    const x = wx + range(random, -90, 90);
    const z = wz + range(random, -90, 90);
    const ground = heightAt(x, z);
    const y = Math.max(altitude + range(random, -14, 14), ground + 32);
    const next = stops[(i + 1) % stops.length];
    const heading = Math.atan2(next[0] - x, next[1] - z);
    rings.push({ x, y, z, heading, radius: RING_RADIUS, passed: false });
  }
  return rings;
}

/** True when the plane's nose is inside the hoop's disc this step. */
export function ringPassed(ring, plane, prevX, prevY, prevZ) {
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const dz = plane.z - ring.z;
  // The plane must cross the ring's plane: the sign of the along-track distance
  // flips between the previous step and this one.
  const along = Math.sin(ring.heading) * dx + Math.cos(ring.heading) * dz;
  const prevAlong = Math.sin(ring.heading) * (prevX - ring.x)
    + Math.cos(ring.heading) * (prevZ - ring.z);
  if (along * prevAlong >= 0) return false;
  const radial = Math.sqrt(dx * dx + dy * dy + dz * dz - along * along);
  return radial < ring.radius;
}

/**
 * A torus mesh for one ring: a tube of RING_TUBE around a circle of
 * RING_RADIUS, 20 segments around the circle and 8 around the tube.
 */
export function buildRingMesh() {
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  const SEG = 20;
  const TUBE = 8;
  for (let i = 0; i <= SEG; i += 1) {
    const a = (i / SEG) * Math.PI * 2;
    const cx = Math.cos(a) * RING_RADIUS;
    const cy = Math.sin(a) * RING_RADIUS;
    for (let j = 0; j <= TUBE; j += 1) {
      const b = (j / TUBE) * Math.PI * 2;
      const nx = Math.cos(a) * Math.cos(b);
      const ny = Math.sin(a) * Math.cos(b);
      const nz = Math.sin(b);
      positions.push(
        cx + nx * RING_TUBE,
        cy + ny * RING_TUBE,
        nz * RING_TUBE,
      );
      normals.push(nx, ny, nz);
      // White vertices: the renderer tints each ring by its state (next gold,
      // passed green, later pale) through the uTint uniform.
      colours.push(1, 1, 1);
    }
  }
  for (let i = 0; i < SEG; i += 1) {
    for (let j = 0; j < TUBE; j += 1) {
      const a = i * (TUBE + 1) + j;
      const b = a + TUBE + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { positions, normals, colours, indices };
}
