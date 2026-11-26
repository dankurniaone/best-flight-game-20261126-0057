[![Skyline Courier](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/competitions/best-flight-game-20261126-0057)
[![Skyline Courier rank](https://make.fun/badge/best-flight-game-20261126-0057/dankurniaone/best-flight-game-20261126-0057/rank.svg)](https://make.fun/competitions/best-flight-game-20261126-0057)
[![Skyline Courier reward](https://make.fun/badge/best-flight-game-20261126-0057/dankurniaone/best-flight-game-20261126-0057/reward.svg)](https://make.fun/competitions/best-flight-game-20261126-0057)

# Skyline Courier

A 3D chase-view courier flight over the Marlin Archipelago, built for the [Make the best flight game](https://make.fun/competitions/best-flight-game-20261126-0057) bounty on make.fun.

Fly the Kestrel-9, a small prop courier, through three sorties:

1. **Ring Run** — thread 8 gold rings around Marlin before the fuel gauge finds empty.
2. **Island Hop** — land gently on Puffin, then Kestrel, then home.
3. **Storm Courier** — six rings in a crosswind, then put her down at Marlin on fumes.

## How to fly

- `W` / `S` — throttle up / down
- `Arrow keys` — pitch and roll (bank to turn)
- `Q` / `E` — rudder
- Mouse — hold the left button and move to steer
- `P` / `Esc` — pause, `R` — restart the sortie, `1` / `2` / `3` — pick a sortie

Land gently on a strip: slow, level, under 34 kt, sink under 5.5 m/s. Watch the fuel — a glide home is a long walk otherwise.

## How to play

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/` is plain static files (WebGL + canvas HUD, synthesised WebAudio, zero assets).

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.
