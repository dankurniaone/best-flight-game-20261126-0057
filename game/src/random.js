// A small seeded random number generator (mulberry32) plus the helpers the world
// builder uses: the same seed gives the same archipelago, the same ring course and
// the same screenshot, which is what makes the staged scenes repeatable.
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max). */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** An integer in [min, max]. */
export function intIn(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** One element of an array, uniformly. */
export function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}

/** Approximate gaussian in [-1, 1] from three uniform draws. */
export function gaussian(random) {
  return (random() + random() + random() - 1.5) / 1.5;
}
