// Skyline Courier's hand-in program (Node 22, standard library only): the game
// is this directory's game/ folder, plain static files a desktop browser loads
// offline (game/index.html and its ES modules, no library and no network
// request), and this program hands it in. It copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library. The game itself is a 3D
// chase-view courier flight over the Marlin Archipelago: three sorties, rings,
// island strips, fuel and damage, all drawn by its own WebGL code.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, mirrored here so a bad hand-in fails loudly at build time
// instead of silently at grading time.
const SCREENSHOT_LIMIT = { max: 4, maxBytes: 262144 };
const GAME_LIMIT = { maxFiles: 993, maxBytes: 50331648, pathMaxBytes: 1000 };

function fail(message: string): never {
  throw new Error(`Skyline Courier hand-in refused: ${message}`);
}

function countGameFiles(dir: string, seen: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stats = statSync(path);
    if (stats.isDirectory()) countGameFiles(path, seen);
    else seen.push(path);
  }
  return seen;
}

function checkShots(dir: string): void {
  if (!existsSync(dir)) fail('screenshots/ is missing — the judge needs 3 or 4 real renders');
  const shots = readdirSync(dir).filter((name) => !name.startsWith('.'));
  if (shots.length < 3 || shots.length > SCREENSHOT_LIMIT.max) {
    fail(`screenshots/ holds ${shots.length} images; the gate wants 3 or 4`);
  }
  for (const name of shots) {
    const size = statSync(join(dir, name)).size;
    if (size > SCREENSHOT_LIMIT.maxBytes) {
      fail(`${name} is ${size} bytes, over the 256 KiB screenshot cap`);
    }
  }
}

function checkGame(dir: string): void {
  const files = countGameFiles(dir);
  if (files.length > GAME_LIMIT.maxFiles) {
    fail(`game/ holds ${files.length} files, over the 993 cap`);
  }
  let bytes = 0;
  for (const file of files) {
    if (Buffer.byteLength(file, 'utf8') > GAME_LIMIT.pathMaxBytes) {
      fail(`path ${file} is over the 1000-byte cap`);
    }
    bytes += statSync(file).size;
  }
  if (bytes > GAME_LIMIT.maxBytes) fail(`game/ is ${bytes} bytes, over the 48 MiB cap`);
}

function handIn(): void {
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  checkGame(gameDir);
  checkShots(shotsDir);

  mkdirSync(out, { recursive: true });
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, {
      text_max_bytes: 163840,
      screenshots: { max: SCREENSHOT_LIMIT.max, max_bytes: SCREENSHOT_LIMIT.maxBytes },
      game_max_files: GAME_LIMIT.maxFiles,
      game_max_bytes: GAME_LIMIT.maxBytes,
      game_path_max_bytes: GAME_LIMIT.pathMaxBytes,
    }),
  );
  console.log(`handed in Skyline Courier to ${out}`);
}

handIn();
